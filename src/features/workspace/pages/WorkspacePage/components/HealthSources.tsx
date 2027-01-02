import { GoogleHealthCard } from '@/features/workspace/components/GoogleHealthCard/GoogleHealthCard'
import { OuraCard } from '@/features/workspace/components/OuraCard/OuraCard'
import type { ProviderLinks } from '../hooks/useProviders'
import type { Status } from '../hooks/useStatus'
import { StatusMessages } from './StatusMessages'

type Props = {
  providers: ProviderLinks
  status: Status
  onSync: () => void
}

/** Linking and syncing Google Health or Oura, shown in the profile. */
export function HealthSources({ providers, status, onSync }: Props) {
  const { googleLinked, oura, connectGoogleHealth, connectOura, disconnectOura } = providers

  return (
    <section className="workspace-sources" aria-labelledby="workspace-sources-title">
      <h3 id="workspace-sources-title">Health data</h3>
      <StatusMessages message={status.message} error={status.error}/>

      {!oura.connected && (
        <GoogleHealthCard
          connected={googleLinked}
          busy={status.busy}
          onConnect={connectGoogleHealth}
          onSync={onSync}
          syncLabel="Sync now"/>
      )}

      <OuraCard
        status={oura}
        busy={status.busy}
        googleLinked={googleLinked}
        onConnect={connectOura}
        onDisconnect={disconnectOura}
        onSync={onSync}
        syncLabel="Sync now"/>
    </section>
  )
}
