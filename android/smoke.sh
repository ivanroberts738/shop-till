#!/bin/bash
# Opens the app on a virtual phone, checks the page really started, and tries the camera.
set -e
A=io.github.ivanroberts738.shoptill
mkdir -p screens
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell pm grant $A android.permission.CAMERA
adb logcat -c
adb shell svc wifi disable; adb shell svc data disable
adb shell am start -W -n $A/.MainActivity
sleep 25
adb exec-out screencap -p > screens/1-start.png
read W H < <(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr x ' ')
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml screens/ui.xml >/dev/null
grep -q 'Scan barcode' screens/ui.xml
B=$(grep -oE 'text="Scan barcode"[^>]*bounds="[^"]+"' screens/ui.xml | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | tr -c '0-9\n' ' ')
set -- $B; adb shell input tap $((($1+$3)/2)) $((($2+$4)/2))
sleep 12
adb exec-out screencap -p > screens/2-camera.png
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml screens/ui2.xml >/dev/null
echo "Scanner message: $(grep -oE 'text="[^"]*(camera|barcode)[^"]*"' screens/ui2.xml | sort -u | tr '\n' ' ')"
adb logcat -d -s ShopTill:V AndroidRuntime:E | tee screens/log.txt
! grep -qE 'E/ShopTill|E ShopTill|FATAL' screens/log.txt
grep -q 'Point the camera at a barcode' screens/ui2.xml
adb shell input keyevent 4; sleep 2
adb exec-out screencap -p > screens/3-back.png
