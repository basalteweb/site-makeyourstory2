#!/bin/bash
set -euo pipefail
set +x
umask 077
cd "$(dirname "$0")/.."
test "$EUID" -eq 0
test "$(pwd -P)" = /home/debian/mys-noel
test -f .env.recette && test ! -L .env.recette
test -t 0 
secret=.env.recette.dialogue
test ! -L "$secret"
unset MYS_DIALOGUE_OPENAI_KEY MYS_DIALOGUE_PUBLIC_ENABLED
printf '\nRecette privée MakeYourStory. Ne saisissez pas cette clé dans ChatGPT.\n'
printf 'Collez ou saisissez la NOUVELLE clé OpenAI (saisie masquée), puis Entrée : '
if ! IFS= read -rs key; then printf '\nSaisie annulée.\n'; exit 1; fi
printf '\n'
if [[ ! "$key" =~ ^sk-(proj-)?[A-Za-z0-9_-]{20,}$ ]]; then
  unset key; printf 'Format de clé non reconnu, aucun fichier modifié.\n'; exit 1
fi
temp=$(mktemp .env.recette.dialogue.XXXXXX)
trap 'rm -f -- "$temp"; unset key' EXIT
printf 'MYS_DIALOGUE_OPENAI_KEY=%s\nMYS_DIALOGUE_TRANSCRIPTION=openai\nMYS_DIALOGUE_MODEL=gpt-5.4-mini\n' "$key" > "$temp"
unset key
mv -T "$temp" "$secret"
printf 'Clé enregistrée de manière privée pour la recette. Aucun changement sur le site public.\n'
