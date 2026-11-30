#!/bin/bash
# Builds the Safari extension (WXT) and the macOS container app (Debug).
#
# The app and its extension share the Lectio login through an App Group container (see
# Shared/LectioSession.swift). On macOS a group only works when it's prefixed with the
# signing team's id ("<team>.dk.lectiomizer") and both bundles are signed by that team;
# ad-hoc signing gets a container it may not write to. Xcode won't sign the group without
# a provisioning setup, so it builds ad-hoc and both bundles are re-signed here with the
# local "Apple Development" identity and the group added.
#   SIGN_IDENTITY=...  to pick another identity.
set -eo pipefail
cd "$(dirname "$0")"
IDENTITY=${SIGN_IDENTITY:-Apple Development}

(cd .. && npx wxt build -b safari)
xcodebuild -quiet -scheme Lectiomizer -configuration Debug -derivedDataPath build \
  CODE_SIGN_IDENTITY="-" CODE_SIGNING_REQUIRED=NO DEVELOPMENT_TEAM="" build

TEAM=$(security find-certificate -c "$IDENTITY" -p | openssl x509 -noout -subject -nameopt multiline | awk -F' = ' '/organizationalUnitName/ {print $2; exit}')
[ -n "$TEAM" ] || { echo "No \"$IDENTITY\" signing certificate found" >&2; exit 1; }
GROUP="$TEAM.dk.lectiomizer"

APP=build/Build/Products/Debug/Lectiomizer.app
ENT=$(mktemp)
for bundle in "$APP/Contents/PlugIns/Lectiomizer Extension.appex" "$APP"; do  # inner bundle first
  codesign -d --entitlements - --xml "$bundle" > "$ENT" 2>/dev/null
  /usr/libexec/PlistBuddy -c 'Delete :com.apple.security.application-groups' "$ENT" 2>/dev/null || true
  /usr/libexec/PlistBuddy -c 'Add :com.apple.security.application-groups array' \
    -c "Add :com.apple.security.application-groups:0 string $GROUP" "$ENT"
  codesign --force --sign "$IDENTITY" --entitlements "$ENT" "$bundle"
done
rm "$ENT"
codesign --verify --deep --strict "$APP"
echo "Built $APP (App Group $GROUP)"
