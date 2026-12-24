#!/bin/bash
# Creates the first owner on the live server. It asks for the details, so none are kept in this project.
read -rp "Agency name: " agency
read -rp "Your full name: " name
read -rp "Your email: " email
ssh -i ~/.ssh/brandsway_vps root@187.53.143.18 \
  "cd /opt/brandsway-schedule && docker compose run --rm -T setup node setup/create-owner.mjs $(printf '%q %q %q' "$agency" "$name" "$email")" < /dev/null
