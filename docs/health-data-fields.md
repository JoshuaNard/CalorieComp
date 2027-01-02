# Health data fields

CalorieComp reads Fitbit data through the Google Health API, and [Oura Ring data](#oura) through the Oura API. Use this guide to see which fields are available, which the dashboard already supports, and what each expansion needs.

## Fields you can display

| Area | Fields | What CalorieComp needs |
|---|---|---|
| Sleep details | Sleep start and end, main sleep and naps, time awake, sleep efficiency, light/deep/REM minutes, and a stage timeline | The Day view already shows the main session, sleep window, time awake, reported stages, and average heart rate when enough samples overlap a stage. Use the existing session payload to add separate nap entries and sleep efficiency when available. Show stage breakdowns only for sessions that report them. [Sleep API guide](https://developers.google.com/health/data-types/sleep) |
| Daily activity | Active Zone Minutes by intensity, active minutes, and floors climbed | Steps and distance are already displayed. Add sync for Active Zone Minutes, active minutes, and floors. Floors depend on device support. [Google Health data types](https://developers.google.com/health/data-types) |
| Calorie burn | Active calories, basal calories, and total calories burned | The Day view already shows active calories and Google's estimated total. When both are available and consistent, it estimates basal burn as total minus active. The demo account also has a synthetic unattributed slice. [Calories API guide](https://developers.google.com/health/data-types/calories) |
| Workouts | Activity type, start time, duration, distance, pace, recorded heart rate, and GPS route | Sync exercise sessions and their associated streams. Show the fields available for each workout. Routes require location access. [Google Health data types](https://developers.google.com/health/data-types) · [OAuth scope mappings](https://developers.google.com/health/migration/api-specifications) |
| Heart and fitness | Resting heart rate, heart-rate trends, time in heart-rate zones, and estimated VO₂ max | Add the relevant daily records and heart-rate streams. Show VO₂ max as a dated estimate when available. [Vitals API guide](https://developers.google.com/health/data-types/vitals) · [Google Health data types](https://developers.google.com/health/data-types) |
| Overnight vitals | HRV in milliseconds, breathing rate, overnight SpO₂, and skin temperature variation | Sync Google's daily summaries. Availability depends on the device and what it recorded that night. [Vitals API guide](https://developers.google.com/health/data-types/vitals) · [Sleep API guide](https://developers.google.com/health/data-types/sleep) |
| Optional logs | Weight, body fat, food and calorie intake, macros, and water | Show entries when users log them or sync a supported source such as a scale. Food and water require nutrition access. [Google Health data types](https://developers.google.com/health/data-types) · [OAuth scope mappings](https://developers.google.com/health/migration/api-specifications) |

## Display rules

- Leave gaps for missing readings. Show zero when the API reports a valid zero for that data type. [Google Health data types](https://developers.google.com/health/data-types)
- Label estimates and preserve the source when displaying device or manual-entry labels. [Google Health source filters](https://developers.google.com/health/filters)
- Use the API's supported query for each type. Daily vitals such as resting heart rate, HRV, breathing rate, and overnight SpO₂ use `list` or `reconcile`. [Google Health data types](https://developers.google.com/health/data-types)

## Oura

Each person syncs from one source: Oura if it's connected, otherwise Google Health. `backend/health/oura_sync.py` stores Oura data in Google Health's format, so the dashboard and competition read both the same way. Field definitions are in the [Oura API reference](https://cloud.ouraring.com/v2/docs).

| Data | Notes |
|---|---|
| Steps, active and total calories | Daily totals only. |
| Distance | Not measured. Oura reports how far walking would have burned the same energy, so cycling or lifting adds distance too. |
| Sleep | Sessions, naps, five-minute stages and heart rate. Oura uploads sleep only when its app is opened, so catch-up syncs recheck the last seven days. |
| Overnight vitals | Heart rate variability, breathing rate and lowest heart rate (shown as resting heart rate) from the main sleep, and average blood oxygen, which needs the SpO2 scope. |
| VO₂ max | Needs the Heart Health scope. |
| Active zone minutes | Not available. |
| Workouts | Type, duration, calories and distance traveled. |
| Workouts timed in the app | Heart rate comes from the ring. Calories and distance come from workouts Oura recorded during it. Steps aren't available, and only a long pause ends a forgotten workout. |
