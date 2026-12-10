#!/bin/sh

work=$(mktemp -d) || exit 1
trap 'rm -rf "$work"' 0
trap 'exit 1' HUP INT TERM

status=0
while IFS= read -r command || [ -n "$command" ]; do
	case "$command" in
		*[![:space:]]*) ;;
		*) continue ;;
	esac
	if sh -c "$command" </dev/null >"$work/output" 2>&1; then
		printf 'PASS %s\n' "$command" >>"$work/summary"
	else
		status=1
		printf '== FAIL %s\n' "$command"
		cat "$work/output"
		printf '\n'
		printf 'FAIL %s\n' "$command" >>"$work/summary"
	fi
done <"$1"

printf 'check summary:\n'
if [ -f "$work/summary" ]; then
	cat "$work/summary"
fi
exit "$status"
