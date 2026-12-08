# PainTracker Mobile App UI
Source baseline: package(1).zip. Four replacement/addition files in src/.

- Native Capacitor builds use the full screen instead of the 520/760px web shell.
- Compact branded header, touch-sized controls and selected bottom-navigation icon capsule.
- Phone category tabs scroll independently; search is above categories. All existing filters remain available.
- Rounds combines the existing patient card and round action buttons; wider native devices show two columns.
- Mobile dialogs are bottom sheets. Existing theme tokens and all existing clinical data/logic are retained.
- Desktop browser shell width remains unchanged. Search order also changes on desktop.

Apply to project root, preferably with a clean Git working tree. Compare the three replacement TSX files if you have edited them after the baseline. 
PowerShell:
    Expand-Archive -LiteralPath "$HOME\Downloads\PainTracker-Mobile-UI.zip" -DestinationPath "D:\Projects\PainTracker" -Force
    npm run typecheck
    npm test
    npx playwright test
    npm run build:apk
    npx cap sync android
    cd android
    .\gradlew assembleDebug

APK: android/app/build/outputs/apk/debug/app-debug.apk
No database migration or new dependency is required for this UI change.
Layout preview (synthetic data) checked in Chromium at 320,375,390,600,760,1060,1280 px in light/dark: no document-level horizontal overflow and no clipped nav label. The preview is not an executable version of PainTracker.
Full project typecheck, E2E and native-device rendering have not been run here.
