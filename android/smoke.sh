#!/bin/bash
# Opens the app on a virtual phone, checks the page really started, and tries the camera.
set -e
report() {
  echo "--- text on screen"; cat screens/*.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | sort -u | head -40
  echo "--- app log"; adb logcat -d | grep -E 'ShopTill|FATAL|AndroidRuntime|chromium' | tail -30
  for f in screens/*.png; do echo "SHOT $f"; convert "$f" -resize 300x -quality 45 jpg:- | base64 -w 0; echo; done
}
trap report EXIT
# The page can take a while on a slow virtual phone, so look more than once.
look() { for i in $(seq 12); do adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1 || true; adb pull /sdcard/u.xml "$2" >/dev/null 2>&1 || true; grep -q "$1" "$2" 2>/dev/null && return 0; sleep 5; done; return 1; }
A=io.github.ivanroberts738.shoptill
mkdir -p screens
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm grant $A android.permission.CAMERA
adb logcat -c
adb shell svc wifi disable; adb shell svc data disable
adb shell am start -W -n $A/.MainActivity
sleep 10
look 'Scan barcode' screens/ui.xml && found=1 || found=0
adb exec-out screencap -p > screens/1-start.png
[ $found = 1 ]
B=$(grep -oE 'text="Scan barcode"[^>]*bounds="[^"]+"' screens/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9\n' ' ')
set -- $B; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2))
look 'Point the camera at a barcode' screens/ui2.xml || true
adb exec-out screencap -p > screens/2-camera.png
echo "Scanner message: $(grep -oE 'text="[^"]*(camera|barcode)[^"]*"' screens/ui2.xml | sort -u | tr '\n' ' ')"
adb logcat -d -s ShopTill:V AndroidRuntime:E | tee screens/log.txt
! grep -qE 'E/ShopTill|E ShopTill|FATAL' screens/log.txt
grep -q 'Point the camera at a barcode' screens/ui2.xml
adb shell input keyevent 4; sleep 2
adb exec-out screencap -p > screens/3-back.png
