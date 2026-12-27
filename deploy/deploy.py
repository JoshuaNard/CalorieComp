"""Stage and activate a CalorieComp release on the Mac server.

Run by the CD workflow on the self-hosted runner after CI passes:
    /usr/bin/python3 deploy/deploy.py <release id>

The checkout must contain the tested frontend build in dist/. Each release gets its own folder
under ~/Sites/caloriecomp/releases with its own virtual environment; `current` points at the
active one. If the new release fails its health check, `current` is pointed back at the previous
release and the services restart on it. Database migrations are not reversed by a rollback.

Written for the macOS system Python (3.9), so it uses only the standard library.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import Request, urlopen

LAUNCHCTL = "/bin/launchctl"
PLUTIL = "/usr/bin/plutil"
UV = "/opt/homebrew/bin/uv"
LABEL_PREFIX = "com.joshnardone.caloriecomp"
# Kept running by launchd and restarted on every release. The backup agent runs on a schedule.
SERVICES = ("api", "watcher", "web")
SITE_URL = "http://127.0.0.1:3002"
KEEP_RELEASES = 5
BOOTSTRAP_ATTEMPTS = 10
RELEASE_ID = re.compile(r"[0-9]+-[0-9]+-[a-f0-9]{40}")
SOURCE = Path(__file__).resolve().parents[1]
TEMPLATES = SOURCE / "deploy" / "launchd"


def state_dir() -> Path:
    return Path.home() / "Sites" / "caloriecomp"


def label(service: str) -> str:
    return f"{LABEL_PREFIX}.{service}"


def launchd_domain() -> str:
    return f"gui/{os.getuid()}"


def launch_agents() -> Path:
    return Path.home() / "Library" / "LaunchAgents"


def run(command: list[str], **kwargs) -> subprocess.CompletedProcess:
    return subprocess.run(command, check=True, **kwargs)


def activate(current: Path, target: Path) -> None:
    """Point `current` at target in one atomic rename."""
    temporary = current.with_name(f".current-{os.getpid()}")
    temporary.symlink_to(target)
    try:
        temporary.replace(current)
    finally:
        if temporary.is_symlink():
            temporary.unlink()


def read_env(path: Path) -> dict[str, str]:
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    return values


def render_agent(template: Path, state: Path) -> str:
    return template.read_text(encoding="utf-8").replace("__STATE__", str(state))


def is_loaded(name: str) -> bool:
    status = subprocess.run(
        [LAUNCHCTL, "print", f"{launchd_domain()}/{name}"], capture_output=True, text=True, check=False
    )
    return status.returncode == 0


def bootstrap(name: str, plist: Path) -> None:
    """Load an agent, retrying while launchd finishes unloading a previous copy.

    `launchctl bootout` returns before the service is gone; bootstrapping too soon fails with
    "Bootstrap failed: 5: Input/output error".
    """
    for attempt in range(BOOTSTRAP_ATTEMPTS):
        result = subprocess.run([LAUNCHCTL, "bootstrap", launchd_domain(), str(plist)],
                                capture_output=True, text=True, check=False)
        if result.returncode == 0 or is_loaded(name):
            break
        if attempt == BOOTSTRAP_ATTEMPTS - 1:
            raise RuntimeError(f"launchctl could not load {name}: {(result.stderr or result.stdout).strip()}")
        time.sleep(1)
    run([LAUNCHCTL, "enable", f"{launchd_domain()}/{name}"])


def unload(name: str) -> None:
    """Unload an agent and wait until launchd has actually removed it."""
    subprocess.run([LAUNCHCTL, "bootout", f"{launchd_domain()}/{name}"], capture_output=True, check=False)
    for _ in range(BOOTSTRAP_ATTEMPTS * 4):
        if not is_loaded(name):
            return
        time.sleep(0.25)


def install_agents(state: Path) -> None:
    """Install or update the LaunchAgents from deploy/launchd, loading any that changed."""
    launch_agents().mkdir(parents=True, exist_ok=True)
    for template in sorted(TEMPLATES.glob("*.plist")):
        name = template.stem
        target = launch_agents() / template.name
        content = render_agent(template, state)
        changed = not target.is_file() or target.read_text(encoding="utf-8") != content
        if changed:
            target.write_text(content, encoding="utf-8")
            run([PLUTIL, "-lint", str(target)], capture_output=True)
        loaded = is_loaded(name)
        if changed and loaded:
            unload(name)
            loaded = False
        if not loaded:
            bootstrap(name, target)


def restart_services(state: Path) -> None:
    for service in SERVICES:
        # A service that isn't loaded (say, after a failed reload) can't be kickstarted; load it instead.
        if not is_loaded(label(service)):
            bootstrap(label(service), launch_agents() / f"{label(service)}.plist")
        run([LAUNCHCTL, "kickstart", "-k", f"{launchd_domain()}/{label(service)}"])
    for service in SERVICES:
        steady = 0
        for _ in range(40):
            status = subprocess.run(
                [LAUNCHCTL, "print", f"{launchd_domain()}/{label(service)}"],
                capture_output=True, text=True, check=False,
            )
            steady = steady + 1 if status.returncode == 0 and "state = running" in status.stdout else 0
            if steady == 4:
                break
            time.sleep(0.25)
        else:
            raise RuntimeError(
                f"{label(service)} did not stay running. Inspect {state / 'logs' / f'{service}.error.log'}"
            )


def verify(release_id: str, host: str) -> None:
    """Check through Caddy that the new frontend is served and the API can reach its database."""
    last_error: Exception | None = None
    for _ in range(30):
        try:
            with urlopen(f"{SITE_URL}/deployment-id.txt", timeout=3) as response:
                if response.read().decode().strip() != release_id:
                    raise OSError("Caddy is not serving the expected release")
            request = Request(f"{SITE_URL}/api/health/", headers={"Host": host})
            with urlopen(request, timeout=5) as response:
                if response.status == 200:
                    return
        except OSError as error:
            last_error = error
        time.sleep(1)
    raise RuntimeError(f"Release {release_id} failed its health check: {last_error}")


def prune(releases: Path, keep: set[Path]) -> None:
    """Remove all but the newest KEEP_RELEASES releases, never touching those in keep."""
    ordered = sorted((path for path in releases.iterdir() if path.is_dir()), key=lambda path: path.stat().st_mtime)
    for old in ordered[:-KEEP_RELEASES]:
        if old.resolve() not in keep:
            shutil.rmtree(old)


def stage(release_id: str, state: Path) -> Path:
    """Copy the checkout into a new release folder and install its dependencies."""
    release = state / "releases" / release_id
    release.mkdir(parents=True)
    for name in ("pyproject.toml", "uv.lock"):
        shutil.copy2(SOURCE / name, release / name)
    shutil.copytree(SOURCE / "backend", release / "backend", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(SOURCE / "deploy", release / "deploy", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(SOURCE / "dist", release / "dist")
    (release / "dist" / "deployment-id.txt").write_text(f"{release_id}\n", encoding="utf-8")
    # Django reads the release root's .env.
    (release / ".env").symlink_to(state / "caloriecomp.env")
    run([UV, "sync", "--locked", "--no-dev", "--python", "3.12"], cwd=release)
    return release


def migrate(release: Path) -> None:
    env = {**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings.production"}
    python = str(release / ".venv" / "bin" / "python")
    for command in (["migrate", "--noinput"], ["createcachetable"]):
        run([python, "backend/manage.py", *command], cwd=release, env=env)


def deploy(release_id: str) -> None:
    if not RELEASE_ID.fullmatch(release_id):
        raise ValueError("Invalid release ID")
    state = state_dir()
    settings_file = state / "caloriecomp.env"
    if not settings_file.is_file():
        raise RuntimeError(f"Create {settings_file} from deploy/caloriecomp.env.example before deploying")
    if not (SOURCE / "dist" / "index.html").is_file():
        raise RuntimeError("Expected the tested frontend build in dist/")
    hosts = [host.strip() for host in read_env(settings_file).get("DJANGO_ALLOWED_HOSTS", "").split(",") if host.strip()]
    if not hosts:
        raise RuntimeError(f"Set DJANGO_ALLOWED_HOSTS in {settings_file}")
    (state / "logs").mkdir(parents=True, exist_ok=True)

    current = state / "current"
    previous = current.resolve(strict=True) if current.is_symlink() else None
    release = stage(release_id, state)
    migrate(release)

    activate(current, release)
    try:
        install_agents(state)
        restart_services(state)
        verify(release_id, hosts[0])
    except (OSError, RuntimeError, subprocess.SubprocessError, KeyboardInterrupt):
        if previous is not None:
            activate(current, previous)
            try:
                restart_services(state)
            except (OSError, RuntimeError, subprocess.SubprocessError) as rollback_error:
                print(f"Rolled back to {previous}, but restarting it failed: {rollback_error}", file=sys.stderr)
            else:
                print(f"Rolled back to {previous}", file=sys.stderr)
        raise

    prune(state / "releases", {release.resolve(), *([previous] if previous else [])})
    print(f"Deployed {release_id}")


if __name__ == "__main__":
    deploy(sys.argv[1])
