#!/usr/bin/env bash
# End-to-end smoke test for the gateway against a running `wrangler dev`
# (default http://localhost:8787). Reads secrets from apps/gateway/.dev.vars.
#   npm run dev      # terminal 1
#   npm run smoke    # terminal 2
# Needs: bash, curl, node. Prints PASS/FAIL per check; exits 1 on any FAIL.
set -uo pipefail

BASE="${GATEWAY_URL:-http://localhost:8787}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VARS="$ROOT/.dev.vars"
[ -f "$VARS" ] || { echo "missing $VARS (copy .dev.vars.example)"; exit 2; }
var() { grep -E "^$1=" "$VARS" | head -1 | cut -d= -f2-; }
DEV_ADMIN_SECRET="$(var DEV_ADMIN_SECRET)"
DEMO_PASSWORD="$(var DEMO_PASSWORD)"
REDIRECT="http://127.0.0.1:8976/callback"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
JAR="$TMP/cookies"

PASSES=0; FAILS=0
pass() { PASSES=$((PASSES + 1)); echo "PASS  $1"; }
fail() { FAILS=$((FAILS + 1)); echo "FAIL  $1${2:+  -- $2}"; }
check() { if [ "$2" = "true" ]; then pass "$1"; else fail "$1" "${3:-}"; fi; }

# j '<js expression over j>' < json  → prints the value (strings raw, others as JSON)
j() {
  node -e '
    let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
      let j; try { j = JSON.parse(s); } catch { process.stdout.write("__not_json__"); return; }
      let v; try { v = new Function("j", "return (" + process.argv[1] + ")")(j); } catch (e) { v = "__error__ " + e.message; }
      process.stdout.write(typeof v === "string" ? v : JSON.stringify(v));
    });' "$1"
}
# tool-result text helper: the first text content of a tools/call response
TEXT='(j.result && j.result.content && j.result.content[0] && j.result.content[0].text) || ""'
SC='(j.result && j.result.structuredContent) || {}'

mcp() { # mcp <token> <json-body>
  curl -s -X POST "$BASE/mcp" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
    -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-11-25' -d "$2"
}
call() { # call <token> <tool> <args-json>
  mcp "$1" "{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"tools/call\",\"params\":{\"name\":\"$2\",\"arguments\":$3}}"
}
dev() { # dev <method> <path> [json-body]
  curl -s -X "$1" "$BASE$2" -H "Authorization: Bearer $DEV_ADMIN_SECRET" -H 'Content-Type: application/json' ${3:+-d "$3"}
}
urlenc() { node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' -- "$1"; }

curl -s -o /dev/null "$BASE/healthz" || { echo "gateway not reachable at $BASE (run: npm run dev)"; exit 2; }
echo "== gateway smoke test against $BASE"

# ------------------------------------------------------------ 401 contract
INIT='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}'
EXPECT_RM="resource_metadata=\"$BASE/.well-known/oauth-protected-resource\""
code=$(curl -s -o /dev/null -D "$TMP/h401" -w '%{http_code}' -X POST "$BASE/mcp" -H 'Content-Type: application/json' -d "$INIT")
wa=$(grep -i '^www-authenticate:' "$TMP/h401" | tr -d '\r')
check "unauthenticated POST /mcp → 401" "$([ "$code" = 401 ] && echo true)" "got $code"
check "401 WWW-Authenticate: Bearer $EXPECT_RM" "$(echo "$wa" | grep -qF "Bearer $EXPECT_RM" && echo true)" "$wa"
code=$(curl -s -o /dev/null -D "$TMP/h401b" -w '%{http_code}' -X POST "$BASE/mcp" -H 'Authorization: Bearer not-a-real-token' -d "$INIT")
check "invalid bearer → 401 with same resource_metadata" "$([ "$code" = 401 ] && grep -qiF "$EXPECT_RM" "$TMP/h401b" && echo true)" "got $code"

# ------------------------------------------------------------ discovery docs
prm=$(curl -s "$BASE/.well-known/oauth-protected-resource")
check "RFC 9728 PRM: resource = $BASE/mcp" "$(echo "$prm" | j "j.resource === '$BASE/mcp'")"
check "RFC 9728 PRM: authorization_servers = [$BASE]" "$(echo "$prm" | j "JSON.stringify(j.authorization_servers) === JSON.stringify(['$BASE'])")"
prm2=$(curl -s "$BASE/.well-known/oauth-protected-resource/mcp")
check "RFC 9728 path-inserted PRM (/mcp) matches" "$([ "$prm" = "$prm2" ] && echo true)"
aasa=$(curl -s "$BASE/.well-known/apple-app-site-association")
check "iPhones are told which addresses open the app, and that /app/v1 isn't one" "$(echo "$aasa" | j "(d => d.appIDs[0].endsWith('.org.biblecli.app') && d.components[0]['/'] === '/app/v1/*' && d.components[0].exclude && d.components.some(c => c['/'] === '/app/*'))(j.applinks.details[0])")" "$aasa"
asm=$(curl -s "$BASE/.well-known/oauth-authorization-server")
check "RFC 8414 ASM: issuer = $BASE" "$(echo "$asm" | j "j.issuer === '$BASE'")"
check "RFC 8414 ASM: authorize/token/register endpoints" "$(echo "$asm" | j "j.authorization_endpoint === '$BASE/authorize' && j.token_endpoint === '$BASE/token' && j.registration_endpoint === '$BASE/register'")"
check "RFC 8414 ASM: PKCE S256 only" "$(echo "$asm" | j "JSON.stringify(j.code_challenge_methods_supported) === '[\"S256\"]'")"
check "RFC 8414 ASM: grants authorization_code + refresh_token, response_type code" "$(echo "$asm" | j "j.grant_types_supported.includes('authorization_code') && j.grant_types_supported.includes('refresh_token') && !j.grant_types_supported.includes('client_credentials') && JSON.stringify(j.response_types_supported) === '[\"code\"]'")"
check "RFC 8414 ASM: client_id_metadata_document_supported (CIMD)" "$(echo "$asm" | j "j.client_id_metadata_document_supported === true")"

# ------------------------------------------------------------ DCR + authorize
reg=$(curl -s -X POST "$BASE/register" -H 'Content-Type: application/json' \
  -d "{\"client_name\":\"Smoke Test Client\",\"redirect_uris\":[\"$REDIRECT\"],\"token_endpoint_auth_method\":\"none\",\"grant_types\":[\"authorization_code\",\"refresh_token\"],\"response_types\":[\"code\"]}")
CLIENT_ID=$(echo "$reg" | j 'j.client_id || ""')
check "DCR: public client registered (auth method none)" "$([ -n "$CLIENT_ID" ] && echo "$reg" | j "j.token_endpoint_auth_method === 'none' && !j.client_secret" )" "$reg"

VERIFIER=$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))')
CHALLENGE=$(node -e 'process.stdout.write(require("crypto").createHash("sha256").update(process.argv[1]).digest("base64url"))' -- "$VERIFIER") # "--": one in 64 of them starts with a dash
STATE="st$RANDOM$RANDOM"
Q="response_type=code&client_id=$(urlenc "$CLIENT_ID")&redirect_uri=$(urlenc "$REDIRECT")&scope=mcp&state=$STATE&code_challenge=$CHALLENGE&code_challenge_method=S256&resource=$(urlenc "$BASE/mcp")"

# PKCE is mandatory for public clients
nopkce="response_type=code&client_id=$(urlenc "$CLIENT_ID")&redirect_uri=$(urlenc "$REDIRECT")&scope=mcp&state=x"
code=$(curl -s -o /dev/null -D "$TMP/hnp" -w '%{http_code}' "$BASE/authorize?$nopkce")
check "authorize without PKCE is rejected" "$( { [ "$code" = 400 ] || { [ "$code" = 302 ] && grep -qi '^location:.*error=' "$TMP/hnp"; }; } && echo true)" "got $code"
plain="$Q"; plain="${plain/code_challenge_method=S256/code_challenge_method=plain}"
code=$(curl -s -o /dev/null -D "$TMP/hpl" -w '%{http_code}' "$BASE/authorize?$plain")
check "authorize with PKCE plain is rejected" "$( { [ "$code" = 400 ] || { [ "$code" = 302 ] && grep -qi '^location:.*error=' "$TMP/hpl"; }; } && echo true)" "got $code"

# the demo password is for local testing; the phone is asked otherwise (see "the phone is the key" below)
page=$(curl -s -c "$JAR" -b "$JAR" "$BASE/authorize?$Q&bcli_password=1")
check "GET /authorize with the test account asked for shows the sign-in stub" "$(echo "$page" | grep -q 'action="/authorize/sign-in"' && echo true)"
code=$(curl -s -o /dev/null -w '%{http_code}' -c "$JAR" -b "$JAR" -X POST "$BASE/authorize/sign-in" \
  --data-urlencode "password=wrong-password" --data-urlencode "continue=?$Q")
check "sign-in with a wrong password → 401" "$([ "$code" = 401 ] && echo true)" "got $code"
loc=$(curl -s -o /dev/null -D - -c "$JAR" -b "$JAR" -X POST "$BASE/authorize/sign-in" \
  --data-urlencode "password=$DEMO_PASSWORD" --data-urlencode "continue=?$Q" | grep -i '^location:' | tr -d '\r' | sed 's/^[Ll]ocation: //')
check "sign-in with the demo password → back to /authorize" "$([[ "$loc" == /authorize\?* ]] && echo true)" "$loc"

consent=$(curl -s -c "$JAR" -b "$JAR" "$BASE$loc")
HANDLE=$(echo "$consent" | sed -n 's/.*name="handle" value="\([^"]*\)".*/\1/p' | head -1)
check "consent page names the client (from DCR metadata)" "$(echo "$consent" | grep -q 'Connect Smoke Test Client to Bible CLI?' && echo true)"
check "consent page itemizes data access + mode picker preset to Full access" "$(echo "$consent" | grep -q 'Read your highlights, notes, research and plans' && echo "$consent" | grep -q 'Change or delete what' && echo "$consent" | grep -q 'name="mode" value="full" checked' && [ -n "$HANDLE" ] && echo true)"
check "consent page warns about a loopback redirect" "$(echo "$consent" | grep -q 'app on your computer' && echo true)"

cb=$(curl -s -o /dev/null -D - -c "$JAR" -b "$JAR" -X POST "$BASE/authorize" \
  --data-urlencode "handle=$HANDLE" --data-urlencode "decision=allow" --data-urlencode "mode=full" | grep -i '^location:' | tr -d '\r' | sed 's/^[Ll]ocation: //')
AUTH_CODE=$(node -e 'const u=new URL(process.argv[1]);process.stdout.write(u.searchParams.get("code")||"")' "$cb" 2>/dev/null)
check "Allow → redirect to client with code, state and iss" "$(node -e 'const u=new URL(process.argv[1]);process.stdout.write(String(u.origin+u.pathname===process.argv[2]&&!!u.searchParams.get("code")&&u.searchParams.get("state")===process.argv[3]&&u.searchParams.get("iss")===process.argv[4]))' "$cb" "$REDIRECT" "$STATE" "$BASE" 2>/dev/null)" "$cb"

bad=$(curl -s -X POST "$BASE/token" -d grant_type=authorization_code --data-urlencode "code=$AUTH_CODE" \
  --data-urlencode "client_id=$CLIENT_ID" --data-urlencode "redirect_uri=$REDIRECT" --data-urlencode "code_verifier=wrong-verifier-wrong-verifier-wrong-verifier-00" --data-urlencode "resource=$BASE/mcp")
check "token exchange with the wrong PKCE verifier fails" "$(echo "$bad" | j "!j.access_token && !!j.error")" "$bad"
tok=$(curl -s -X POST "$BASE/token" -d grant_type=authorization_code --data-urlencode "code=$AUTH_CODE" \
  --data-urlencode "client_id=$CLIENT_ID" --data-urlencode "redirect_uri=$REDIRECT" --data-urlencode "code_verifier=$VERIFIER" --data-urlencode "resource=$BASE/mcp")
AT=$(echo "$tok" | j 'j.access_token || ""'); RT=$(echo "$tok" | j 'j.refresh_token || ""')
if [ -n "$AT" ] && [ -n "$RT" ]; then pass "code → token exchange (PKCE S256) returns access + refresh tokens"
else
  # The wrong-verifier attempt may burn the code on some servers; report clearly.
  fail "code → token exchange (PKCE S256) returns access + refresh tokens" "$tok"
fi
check "token response is audience-bound to $BASE/mcp (RFC 8707)" "$(echo "$tok" | j "j.resource === '$BASE/mcp' || (Array.isArray(j.resource) && j.resource[0] === '$BASE/mcp')")" "$tok"

init=$(mcp "$AT" "$INIT")
check "OAuth: initialize → serverInfo bible-cli-gateway, negotiated 2025-11-25" "$(echo "$init" | j "j.result.serverInfo.name === 'bible-cli-gateway' && j.result.protocolVersion === '2025-11-25'")" "$init"
check "OAuth: instructions = how to show things, then the upstream's, then the user-data block" "$(echo "$init" | j "(at => at[0] === 0 && at[0] < at[1] && at[1] < at[2])(['## Show Scripture', 'Bible study tools', \"The user's own Bible CLI data\"].map(x => j.result.instructions.indexOf(x)))")"
old=$(mcp "$AT" '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"1999-01-01","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}')
check "OAuth: unsupported protocol version → server's latest" "$(echo "$old" | j "j.result.protocolVersion === '2025-11-25'")"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/mcp" -H "Authorization: Bearer $AT" -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","method":"notifications/initialized"}')
check "OAuth: notifications/initialized → 202" "$([ "$code" = 202 ] && echo true)" "got $code"
check "OAuth: ping" "$(mcp "$AT" '{"jsonrpc":"2.0","id":3,"method":"ping"}' | j "JSON.stringify(j.result) === '{}'")"

tl=$(mcp "$AT" '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
check "OAuth: tools/list has ≥25 upstream + 17 user tools" "$(echo "$tl" | j "j.result.tools.length >= 42 && ['passage','quotations','word_study'].every(n => j.result.tools.some(t => t.name === n)) && ['get_inbox','list_highlights','save_research','save_note','save_plan'].every(n => j.result.tools.some(t => t.name === n))")" "$(echo "$tl" | j 'j.result ? j.result.tools.length : j')"
check "OAuth: every tool has annotations (4 hints) + a title" "$(echo "$tl" | j "j.result.tools.every(t => t.annotations && ['readOnlyHint','destructiveHint','idempotentHint','openWorldHint'].every(k => typeof t.annotations[k] === 'boolean') && (t.title || t.annotations.title))")"
check "OAuth: write tools annotated readOnlyHint=false, destructiveHint=false" "$(echo "$tl" | j "j.result.tools.filter(t => t.name.startsWith('save_')).every(t => t.annotations.readOnlyHint === false && t.annotations.destructiveHint === false)")"
check "OAuth: tools/list has the 5 Questions tools, annotated (reads read-only; writes non-destructive; move_question idempotent)" "$(echo "$tl" | j "(f => ['list_questions','get_question'].every(n => f(n) && f(n).annotations.readOnlyHint === true) && ['create_question','move_question','answer_question'].every(n => f(n) && f(n).annotations.readOnlyHint === false && f(n).annotations.destructiveHint === false && f(n).annotations.openWorldHint === false) && f('move_question').annotations.idempotentHint === true && f('answer_question').annotations.idempotentHint === false && !!f('answer_question').title)(n => j.result.tools.find(t => t.name === n))")"
check "OAuth: instructions include the Questions board block" "$(echo "$init" | j "j.result.instructions.includes('## Questions board') && j.result.instructions.includes('answer_question')")"

ps=$(call "$AT" passage '{"ref":"John 3:16"}')
check "OAuth: tools/call passage John 3:16 returns the text" "$(echo "$ps" | j "($TEXT).includes('For God so loved the world')")" "$(echo "$ps" | head -c 300)"
code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/mcp" -H "Authorization: Bearer $AT")
check "OAuth: authenticated GET /mcp → 405 (no SSE)" "$([ "$code" = 405 ] && echo true)" "got $code"
code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE/mcp" -H "Authorization: Bearer $AT")
check "OAuth: DELETE /mcp → 204" "$([ "$code" = 204 ] && echo true)" "got $code"

r1=$(curl -s -X POST "$BASE/token" -d grant_type=refresh_token --data-urlencode "refresh_token=$RT" --data-urlencode "client_id=$CLIENT_ID")
AT2=$(echo "$r1" | j 'j.access_token || ""'); RT2=$(echo "$r1" | j 'j.refresh_token || ""')
check "refresh: new access token + rotated refresh token" "$([ -n "$AT2" ] && [ -n "$RT2" ] && [ "$RT2" != "$RT" ] && [ "$AT2" != "$AT" ] && echo true)" "$r1"
check "refresh: new access token works on /mcp" "$(mcp "$AT2" '{"jsonrpc":"2.0","id":3,"method":"ping"}' | j "JSON.stringify(j.result) === '{}'")"
r2=$(curl -s -X POST "$BASE/token" -d grant_type=refresh_token --data-urlencode "refresh_token=$RT2" --data-urlencode "client_id=$CLIENT_ID")
RT3=$(echo "$r2" | j 'j.refresh_token || ""')
check "refresh: rotated refresh token refreshes again" "$([ -n "$RT3" ] && [ "$RT3" != "$RT2" ] && echo true)" "$r2"
r0=$(curl -s -o "$TMP/r0" -w '%{http_code}' -X POST "$BASE/token" -d grant_type=refresh_token --data-urlencode "refresh_token=$RT" --data-urlencode "client_id=$CLIENT_ID")
check "refresh: the original refresh token is dead after rotation" "$([ "$r0" = 400 ] && j 'j.error === "invalid_grant"' < "$TMP/r0" | grep -q true && echo true)" "got $r0 $(cat "$TMP/r0")"

# Cancel on the consent screen → access_denied back to the client
STATE2="st$RANDOM"; Q2="${Q/state=$STATE/state=$STATE2}"
consent2=$(curl -s -c "$JAR" -b "$JAR" "$BASE/authorize?$Q2")
H2=$(echo "$consent2" | sed -n 's/.*name="handle" value="\([^"]*\)".*/\1/p' | head -1)
cb2=$(curl -s -o /dev/null -D - -c "$JAR" -b "$JAR" -X POST "$BASE/authorize" --data-urlencode "handle=$H2" --data-urlencode "decision=cancel" | grep -i '^location:' | tr -d '\r')
check "Cancel → redirect with error=access_denied" "$(echo "$cb2" | grep -q "error=access_denied" && echo "$cb2" | grep -q "state=$STATE2" && echo true)" "$cb2"

# ------------------------------------------------------------ personal access tokens
dev POST /dev/consent '{"granted":false}' >/dev/null
ro=$(dev POST /dev/tokens '{"name":"Smoke read-only","mode":"read_only"}')
RO=$(echo "$ro" | j 'j.token || ""')
check "PAT: mint read_only via /dev/tokens (bcli_pat_ + 32+ chars, last4 shown)" "$(echo "$ro" | j "/^bcli_pat_[A-Za-z0-9_-]+$/.test(j.token) && j.token.length >= 41 && j.last4 === j.token.slice(-4) && j.expires_at === null && j.daily_limit === 100")" "$ro"
rol=$(mcp "$RO" '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
check "PAT read_only: tools/list has no save_* tools (but keeps read tools)" "$(echo "$rol" | j "j.result.tools.length >= 34 && !j.result.tools.some(t => t.name.startsWith('save_')) && j.result.tools.some(t => t.name === 'search_research')")"
check "PAT read_only: tools/list hides create/move/answer_question (keeps list/get_question)" "$(echo "$rol" | j "!j.result.tools.some(t => ['create_question','move_question','answer_question'].includes(t.name)) && ['list_questions','get_question'].every(n => j.result.tools.some(t => t.name === n))")"
rq=$(call "$RO" move_question '{"id":"qst_x","status":"researching"}')
check "PAT read_only: a stale move_question call gets the read-only error pointing to the app" "$(echo "$rq" | j "j.result.isError === true && ($TEXT).includes('Read only') && ($TEXT).includes('app → Agents')")" "$rq"
rs=$(call "$RO" save_research '{"title":"x","body_md":"x","refs":["John 1:1"]}')
check "PAT read_only: a stale save call gets an error pointing to the app" "$(echo "$rs" | j "j.result.isError === true && ($TEXT).includes('app → Agents')")" "$rs"
nobad=$(curl -s -X POST "$BASE/dev/tokens" -H 'Authorization: Bearer wrong' -d '{"name":"x"}' -o /dev/null -w '%{http_code}')
check "PAT: /dev/tokens rejects a wrong admin secret" "$([ "$nobad" = 401 ] && echo true)" "got $nobad"

fa=$(dev POST /dev/tokens '{"name":"Smoke full","mode":"full"}')
FA=$(echo "$fa" | j 'j.token || ""'); FA_LAST4=$(echo "$fa" | j 'j.last4 || ""')
sv=$(call "$FA" save_research '{"title":"Abide in John 15","body_md":"OBSERVED: menō recurs through 15:1-11.","refs":["John 15:1-11"],"summary":"Abiding","tags":["abide"]}')
check "PAT full: save_research [John 15:1-11] → saved" "$(echo "$sv" | j "(s => s.status === 'saved' && s.kind === 'research' && /^rsc_/.test(s.id) && s.app_url.endsWith('/research/' + s.id) && s.refs[0] === 'John 15:1–11')($SC)")" "$(echo "$sv" | head -c 400)"
hz=$(call "$FA" save_research '{"title":"Bad ref","body_md":"x","refs":["Hezekiah 3:1"]}')
check "PAT full: save_research [Hezekiah 3:1] → helpful error" "$(echo "$hz" | j "j.result.isError === true && ($TEXT).includes('Hezekiah') && ($TEXT).includes('not a Bible reference') && ($TEXT).includes('e.g.')")" "$(echo "$hz" | j "$TEXT")"
nr=$(call "$FA" save_note '{"text":"Rest is a gift.","type":"sermon"}')
check "PAT full: a sermon note about no passage → saved" "$(echo "$nr" | j "($SC).status === 'saved' && ($SC).refs.length === 0 && ($SC).message.startsWith(\"Saved to the user's Bible CLI journal. \")")" "$nr"
pl=$(call "$FA" save_plan '{"name":"Comfort","scope":"Isaiah 40-55","unit":"chapter","pace":1}')
check "PAT full: save_plan Isaiah 40-55 → saved" "$(echo "$pl" | j "($SC).status === 'saved' && ($SC).kind === 'plan'")" "$(echo "$pl" | head -c 300)"
lh=$(call "$FA" list_highlights '{}')
check "PAT full: list_highlights without consent → consent_needed (isError false)" "$(echo "$lh" | j "j.result.isError === false && ($SC).status === 'consent_needed' && ($SC).message.includes('app → Agents')")" "$lh"
ib=$(call "$FA" get_inbox '{}')
check "PAT full: get_inbox works without consent" "$(echo "$ib" | j "j.result.isError === false && Array.isArray(($SC).shares)")"
qt=$(call "$FA" quotations '{"ref":"Matt 1:23"}')
check "PAT full: quotations Matt 1:23 returns LXX Isaiah 7:14 Greek" "$(echo "$qt" | j "($TEXT).includes('Isaiah 7:14 (LXX)') && ($TEXT).includes('παρθενο')")" "$(echo "$qt" | head -c 300)"
uk=$(call "$FA" no_such_tool '{}')
check "PAT full: unknown tool → JSON-RPC error" "$(echo "$uk" | j "!!j.error && j.error.code === -32602")" "$uk"
um=$(mcp "$FA" '{"jsonrpc":"2.0","id":9,"method":"tasks/list","params":{}}')
check "PAT full: unknown method → -32601" "$(echo "$um" | j "j.error && j.error.code === -32601")"

dev POST /dev/consent '{"granted":true}' >/dev/null
lh2=$(call "$FA" list_highlights '{}')
check "consent granted: list_highlights → empty, well-formed" "$(echo "$lh2" | j "Array.isArray(($SC).highlights) && Array.isArray(($SC).color_legend) && ($SC).count === 0")" "$lh2"
sr=$(call "$RO" search_research '{"ref":"John 15:5"}')
check "consent granted: search_research (another agent) finds the saved research by ref" "$(echo "$sr" | j "($SC).research.some(r => r.title === 'Abide in John 15' && r.source.display_name === 'Smoke full')")" "$(echo "$sr" | head -c 300)"
# -- a plan with passages for each day and something to do after reading, then more added to it
pd=$(call "$FA" save_plan '{"name":"A few days on prayer","about":"Three prayers, one a day.","after":[{"type":"pray","text":"Who is on your heart?","people":["Ruth"]}],"days":[{"day":1,"read":"1 Samuel 2:1-10","title":"Hannah"},{"day":2,"read":"Jude"},{"day":3,"read":"John 17"}]}')
PD=$(echo "$pd" | j "($SC).id || ''")
check "plans: an agent picks each day's passage and what comes after it" "$(echo "$pd" | j "($SC).status === 'saved' && /^pln_/.test(($SC).id)")" "$(echo "$pd" | head -c 400)"
ad=$(call "$FA" add_to_plan "{\"id\":\"$PD\",\"days\":[{\"day\":2,\"note\":\"Read it aloud.\",\"after\":[{\"type\":\"question\",\"text\":\"What is Jude worried about?\"}]}]}")
one=$(call "$FA" list_plans "{\"id\":\"$PD\"}")
check "plans: add_to_plan adds a day and leaves the rest; list_plans with an id shows all of it" "$(echo "$ad" | j "($SC).status === 'saved'" | grep -q true && echo "$one" | j "(p => p.days === 3 && p.schedule[0].read[0] === '1 Samuel 2:1–10' && p.guide.about === 'Three prayers, one a day.' && p.guide.after[0].people[0] === 'Ruth' && p.guide.days.some(d => d.day === 1 && d.title === 'Hannah') && p.guide.days.some(d => d.day === 2 && d.note === 'Read it aloud.' && d.after[0].type === 'question'))(($SC).plan)")" "$(echo "$ad$one" | head -c 900)"
td=$(call "$FA" show_today "{\"id\":\"$PD\"}"); tb=$(call "$FA" open_page '{"ref":"1 Samuel 2:1-10"}')
check "plans: show_today has the day's reading and somebody reading it, and the passage has the plan under it" "$(echo "$td" | j "(p => p.kind === 'today' && p.one && p.plans[0].day === 1 && p.plans[0].title === 'Hannah' && p.plans[0].reads[0].ref === '1 Samuel 2:1–10' && /^https?:/.test(p.plans[0].reads[0].sounds[0].url) && p.plans[0].after.length === 1)(($SC).page)" | grep -q true && echo "$tb" | j "(p => p.foot.id === '$PD' && p.foot.day === 1 && p.foot.next === 'Jude')(($SC).page)")" "$(echo "$td$tb" | head -c 900)"
bd=$(call "$FA" add_to_plan "{\"id\":\"$PD\",\"days\":[{\"day\":9,\"note\":\"x\"}]}")
ar=$(call "$RO" add_to_plan "{\"id\":\"$PD\",\"about\":\"x\"}")
check "plans: a day past the end is refused, and so is a read-only agent" "$(echo "$bd" | j "j.result.isError === true && ($TEXT).includes('3 days')" | grep -q true && echo "$ar" | j "j.result.isError === true && ($TEXT).includes('Read only')")" "$(echo "$bd$ar" | head -c 600)"
dev POST /dev/consent '{"granted":false}' >/dev/null

ap=$(dev POST /dev/tokens '{"name":"Smoke approval","mode":"approval"}'); AP=$(echo "$ap" | j 'j.token')
an=$(call "$AP" save_note '{"text":"Pray through Psalm 23.","type":"prayer","refs":["Ps 23"]}')
check "PAT approval: save_note → pending_approval reason mode" "$(echo "$an" | j "($SC).status === 'pending_approval' && ($SC).reason === 'mode' && /^nte_/.test(($SC).id)")" "$(echo "$an" | head -c 300)"

# ------------------------------------------------------------ Questions board
# DO state persists between runs, so seeded questions carry a run tag and checks go by id.
RUN="run$RANDOM$RANDOM"
lq0=$(call "$FA" list_questions '{}')
check "questions: list_questions without consent → consent_needed" "$(echo "$lq0" | j "j.result.isError === false && ($SC).status === 'consent_needed'")" "$lq0"
q1=$(dev POST /dev/questions "{\"text\":\"What does it mean to abide in the vine? $RUN\",\"refs\":[\"John 15:5\"]}"); Q1=$(echo "$q1" | j '(j.question && j.question.id) || ""')
q2=$(dev POST /dev/questions "{\"text\":\"Why did Jesus weep at Lazarus' tomb? $RUN\"}"); Q2=$(echo "$q2" | j '(j.question && j.question.id) || ""')
check "questions: /dev/questions seeds two user questions (one tagged John 15:5)" "$([ -n "$Q1" ] && [ -n "$Q2" ] && echo "$q1" | j "j.question.status === 'inbox' && j.question.source.kind === 'user' && j.question.refs[0] === 'John 15:5'" | grep -q true && echo true)" "$q1 $q2"
dev POST /dev/consent '{"granted":true}' >/dev/null
lq=$(call "$FA" list_questions '{}')
check "questions: list_questions (default inbox + researching) returns both seeded questions" "$(echo "$lq" | j "(qs => qs.some(q => q.id === '$Q1' && q.status === 'inbox' && q.answered === false && q.refs[0] === 'John 15:5') && qs.some(q => q.id === '$Q2'))(($SC).questions)")" "$(echo "$lq" | head -c 400)"
lqr=$(call "$FA" list_questions '{"ref":"John 15"}')
check "questions: list_questions ref \"John 15\" returns the tagged one only" "$(echo "$lqr" | j "(qs => qs.some(q => q.id === '$Q1') && !qs.some(q => q.id === '$Q2'))(($SC).questions)")" "$(echo "$lqr" | head -c 400)"
lqb=$(call "$FA" list_questions '{"ref":"Hezekiah 3"}')
check "questions: list_questions with a bad ref → helpful error" "$(echo "$lqb" | j "j.result.isError === true && ($TEXT).includes('Hezekiah 3') && ($TEXT).includes('not a Bible reference') && ($TEXT).includes('e.g.')")" "$(echo "$lqb" | j "$TEXT")"
cqb=$(call "$FA" create_question '{"text":"Bad tag","refs":["Hezekiah 3:1"]}')
check "questions: create_question with a bad ref → helpful error" "$(echo "$cqb" | j "j.result.isError === true && ($TEXT).includes('not a Bible reference')")" "$(echo "$cqb" | j "$TEXT")"

mv=$(call "$FA" move_question "{\"id\":\"$Q1\",\"status\":\"researching\"}")
check "questions: move_question → researching sets researching_by = this agent" "$(echo "$mv" | j "(s => s.status === 'saved' && s.kind === 'question_move' && s.question_id === '$Q1' && s.question.status === 'researching' && s.question.researching_by.display_name === 'Smoke full' && s.app_url.endsWith('/app/question/$Q1'))($SC)")" "$(echo "$mv" | head -c 400)"
mv2=$(call "$FA" move_question "{\"id\":\"$Q1\",\"status\":\"researching\"}")
check "questions: move_question again is idempotent (saved, unchanged)" "$(echo "$mv2" | j "($SC).status === 'saved' && ($SC).unchanged === true")" "$(echo "$mv2" | head -c 300)"
lqi=$(call "$FA" list_questions '{"status":"inbox"}'); lqs=$(call "$FA" list_questions '{"status":"researching"}')
check "questions: status filter (inbox has Q2 not Q1; researching has Q1)" "$(echo "$lqi" | j "(qs => qs.some(q => q.id === '$Q2') && !qs.some(q => q.id === '$Q1'))(($SC).questions)" | grep -q true && echo "$lqs" | j "(($SC).questions).some(q => q.id === '$Q1')")"
mva=$(call "$FA" move_question "{\"id\":\"$Q1\",\"status\":\"answered\"}")
check "questions: move_question → answered without an answer → error pointing to answer_question" "$(echo "$mva" | j "j.result.isError === true && ($TEXT).includes('answer_question')")" "$(echo "$mva" | j "$TEXT")"
mvn=$(call "$FA" move_question '{"id":"qst_does_not_exist","status":"researching"}')
check "questions: move_question on an unknown id → error" "$(echo "$mvn" | j "j.result.isError === true && ($TEXT).includes('list_questions')")" "$(echo "$mvn" | j "$TEXT")"

aq=$(call "$FA" answer_question "{\"id\":\"$Q1\",\"answer\":\"OBSERVED: menō recurs ten times in John 15:1-11. $RUN\",\"refs\":[\"John 15:1-11\"],\"sources\":[\"word_study G3306\",\"passage John 15:1-11\"]}")
check "questions: answer_question with refs + sources → saved, status answered" "$(echo "$aq" | j "(s => s.status === 'saved' && s.kind === 'question_answer' && s.question.status === 'answered' && s.research_id === null)($SC)")" "$(echo "$aq" | head -c 400)"
gq=$(call "$RO" get_question "{\"id\":\"$Q1\"}")
check "questions: get_question shows the answer + answered_by (from another agent)" "$(echo "$gq" | j "(q => q.status === 'answered' && q.answered === true && q.answer.body_md.includes('menō') && q.answer.answered_by.display_name === 'Smoke full' && q.answer.refs[0] === 'John 15:1–11' && q.answer.sources.length === 2 && !!q.answer.answered_at && q.answer.research_id === null && q.text.includes('$RUN'))(($SC).question)")" "$(echo "$gq" | head -c 500)"
lqa=$(call "$FA" list_questions '{"status":"answered"}')
check "questions: list_questions status answered → answered flag + short excerpt" "$(echo "$lqa" | j "(($SC).questions).some(q => q.id === '$Q1' && q.answered === true && q.answer_excerpt.startsWith('OBSERVED') && q.answer === undefined)")" "$(echo "$lqa" | head -c 300)"
aq2=$(call "$FA" answer_question "{\"id\":\"$Q1\",\"answer\":\"replacement\"}")
check "questions: answer_question on an already-answered question → error (no silent overwrite)" "$(echo "$aq2" | j "j.result.isError === true && ($TEXT).includes('already answered')")" "$(echo "$aq2" | j "$TEXT")"

ar=$(call "$FA" answer_question "{\"id\":\"$Q2\",\"answer\":\"OBSERVED: Jesus wept (John 11:35). $RUN\",\"refs\":[\"John 11:33-36\"],\"sources\":[\"passage John 11\"],\"save_as_research\":true}")
RID=$(echo "$ar" | j "($SC).research_id || ''")
check "questions: answer_question save_as_research → saved with research_id" "$(echo "$ar" | j "($SC).status === 'saved' && /^rsc_/.test(($SC).research_id) && ($SC).question.answer.research_id === ($SC).research_id")" "$(echo "$ar" | head -c 400)"
srq=$(call "$FA" search_research "{\"query\":\"$RUN\"}")
check "questions: search_research finds the research item, linked by question_id" "$(echo "$srq" | j "(($SC).research).some(r => r.id === '$RID' && r.question_id === '$Q2' && r.refs[0] === 'John 11:33–36' && r.title.startsWith('Why did Jesus weep'))")" "$(echo "$srq" | head -c 400)"

cq=$(call "$FA" create_question "{\"text\":\"Follow up: the vine in Isaiah 5? $RUN\"}")
Q3=$(echo "$cq" | j "($SC).question_id || ''")
check "questions: create_question by an agent → inbox with agent source" "$(echo "$cq" | j "(s => s.status === 'saved' && s.kind === 'question' && s.id === s.question_id && /^qst_/.test(s.id) && s.question.status === 'inbox' && s.question.source.kind === 'agent' && s.question.source.display_name === 'Smoke full')($SC)")" "$(echo "$cq" | head -c 400)"
anr=$(call "$FA" answer_question "{\"id\":\"$Q3\",\"answer\":\"x\",\"save_as_research\":true}")
check "questions: save_as_research with no refs on answer or question → saved, tied to nothing" "$(echo "$anr" | j "($SC).status === 'saved' && /^rsc_/.test(($SC).research_id)")" "$(echo "$anr" | j "$TEXT")"
g3=$(call "$FA" get_question "{\"id\":\"$Q3\"}")
check "questions: …and the question has its answer" "$(echo "$g3" | j "($SC).question.status === 'answered' && ($SC).question.answer.body_md === 'x'")" "$(echo "$g3" | head -c 300)"

q4=$(dev POST /dev/questions "{\"text\":\"Approval-mode question $RUN\",\"refs\":[\"Ps 23\"]}"); Q4=$(echo "$q4" | j '(j.question && j.question.id) || ""')
apq=$(call "$AP" answer_question "{\"id\":\"$Q4\",\"answer\":\"pending answer\",\"refs\":[\"Ps 23:1\"]}")
check "questions: approval-mode answer_question → pending_approval reason mode" "$(echo "$apq" | j "(s => s.status === 'pending_approval' && s.reason === 'mode' && /^qan_/.test(s.id) && s.kind === 'question_answer' && s.question_id === '$Q4' && s.question === undefined)($SC)")" "$(echo "$apq" | head -c 400)"
apm=$(call "$AP" move_question "{\"id\":\"$Q4\",\"status\":\"researching\"}")
g4=$(call "$FA" get_question "{\"id\":\"$Q4\"}")
check "questions: …approval-mode move/answer leave the question unchanged" "$(echo "$apm" | j "($SC).status === 'pending_approval' && ($SC).kind === 'question_move'" | grep -q true && echo "$g4" | j "($SC).question.status === 'inbox' && ($SC).question.answer === null && ($SC).question.researching_by === null")" "$(echo "$apm" | head -c 200) $(echo "$g4" | head -c 300)"
gqn=$(call "$FA" get_question '{"id":"qst_does_not_exist"}')
check "questions: get_question unknown id → not_found" "$(echo "$gqn" | j "j.result.isError === false && ($SC).status === 'not_found'")" "$gqn"
qact=$(dev GET /dev/agents)
check "questions: activity log has each Questions tool, no content" "$(echo "$qact" | j "['list_questions','get_question','create_question','move_question','answer_question'].every(n => j.activity.some(a => a.tool === n)) && !JSON.stringify(j.activity).includes('$RUN')")"
# Counting: an idempotent move counts 0; answer + save_as_research counts as ONE save.
os=$(dev POST /dev/tokens '{"name":"Smoke one-save","mode":"full","daily_limit":3}'); OS=$(echo "$os" | j 'j.token')
q5=$(dev POST /dev/questions "{\"text\":\"Counting question $RUN\",\"refs\":[\"Rom 8:28\"]}"); Q5=$(echo "$q5" | j '(j.question && j.question.id) || ""')
c1=$(call "$OS" move_question "{\"id\":\"$Q5\",\"status\":\"researching\"}" | j "($SC).status")
c2=$(call "$OS" move_question "{\"id\":\"$Q5\",\"status\":\"researching\"}" | j "($SC).unchanged === true")
c3=$(call "$OS" answer_question "{\"id\":\"$Q5\",\"answer\":\"OBSERVED: …\",\"save_as_research\":true}" | j "($SC).status + ' ' + !!($SC).research_id")
c4=$(call "$OS" save_note '{"text":"third save","refs":["Rom 8:28"]}' | j "($SC).status")
c5=$(call "$OS" save_note '{"text":"fourth save","refs":["Rom 8:28"]}' | j "($SC).status + ' ' + ($SC).reason")
check "questions: daily limit 3 — move(1) + idempotent move(0) + answer w/ research(1) + note(1) saved; next → daily_limit" "$([ "$c1" = saved ] && [ "$c2" = true ] && [ "$c3" = "saved true" ] && [ "$c4" = saved ] && [ "$c5" = "pending_approval daily_limit" ] && echo true)" "$c1 | $c2 | $c3 | $c4 | $c5"
dev DELETE "/dev/tokens/$(echo "$os" | j 'j.agent_id')" >/dev/null
dev POST /dev/consent '{"granted":false}' >/dev/null

dl=$(dev POST /dev/tokens '{"name":"Smoke daily limit","mode":"full"}'); DL=$(echo "$dl" | j 'j.token')
ok=0
for i in $(seq 1 100); do
  s=$(call "$DL" save_note "{\"text\":\"note $i\",\"refs\":[\"Gen 1:$i\"]}" | j "($SC).status")
  [ "$s" = saved ] && ok=$((ok + 1))
done
n101=$(call "$DL" save_note '{"text":"note 101","refs":["Gen 2:1"]}')
check "daily limit: saves 1-100 saved, #101 → pending_approval reason daily_limit" "$([ "$ok" = 100 ] && echo "$n101" | j "($SC).status === 'pending_approval' && ($SC).reason === 'daily_limit'" | grep -q true && echo true)" "saved=$ok $(echo "$n101" | head -c 200)"
cq101=$(call "$DL" create_question '{"text":"Over the limit?"}')
check "daily limit: create_question past the limit → pending_approval reason daily_limit" "$(echo "$cq101" | j "($SC).status === 'pending_approval' && ($SC).reason === 'daily_limit' && ($SC).kind === 'question'")" "$(echo "$cq101" | head -c 200)"

ex=$(dev POST /dev/tokens '{"name":"Smoke expiring","mode":"full","expires_in_seconds":1}'); EX=$(echo "$ex" | j 'j.token')
sleep 2
code=$(curl -s -o /dev/null -D "$TMP/hex" -w '%{http_code}' -X POST "$BASE/mcp" -H "Authorization: Bearer $EX" -d "$INIT")
check "PAT: expired token → 401 with the same contract" "$([ "$code" = 401 ] && grep -qiF "$EXPECT_RM" "$TMP/hex" && echo true)" "got $code"

rv=$(dev DELETE "/dev/tokens/$FA_LAST4")
check "PAT: revoke by last4" "$(echo "$rv" | j "j.revoked && j.revoked.length === 1")" "$rv"
code=$(curl -s -o /dev/null -D "$TMP/hrv" -w '%{http_code}' -X POST "$BASE/mcp" -H "Authorization: Bearer $FA" -d "$INIT")
check "PAT: revoked token → 401 with the same contract" "$([ "$code" = 401 ] && grep -qiF "$EXPECT_RM" "$TMP/hrv" && echo true)" "got $code"

act=$(dev GET /dev/agents)
check "activity log records tool names + counts, never content" "$(echo "$act" | j "j.activity.length > 0 && j.activity.every(a => Object.keys(a).sort().join() === 'agent_id,count,status,tool,ts') && !JSON.stringify(j).includes('menō')")"

# ------------------------------------------------------------ device linking + current reading
# appc <method> <path> <token|""> [json-body] → HTTP status; body in $TMP/app
appc() {
  curl -s -o "$TMP/app" -w '%{http_code}' -X "$1" "$BASE$2" ${3:+-H "Authorization: Bearer $3"} -H 'Content-Type: application/json' ${4:+-d "$4"}
}
app() { appc "$@" >/dev/null; cat "$TMP/app"; }
# mkctx '<js overrides, `now` in scope>' [device_id] → a ReadingContextUpdate JSON body
mkctx() {
  node -e 'const now = Date.now(); const o = new Function("now", "return (" + process.argv[1] + ")")(now);
    process.stdout.write(JSON.stringify({ device_id: process.argv[2], device_label: "Smoke iPhone", book: 43, chapter: 15,
      translation: "BSB", selected: [], app_state: "foreground", opened_at: now - 60000, seen_at: now - 1000, seq: 1, ...o }))' "$1" "${2:-$DEV_ID}"
}
CUR='(j.result && j.result.structuredContent) || {}'
U2=usr_smoke2
DEV_ID="smoke-ios-$RUN"
LJAR="$TMP/linkjar"
dev DELETE /dev/devices >/dev/null; dev DELETE "/dev/devices?user_id=$U2" >/dev/null   # clean slate (DO state persists)
dev POST /dev/consent '{"granted":true}' >/dev/null
cr=$(dev POST /dev/tokens '{"name":"Smoke reader","mode":"read_only"}'); CR=$(echo "$cr" | j 'j.token'); CR_AGENT=$(echo "$cr" | j 'j.agent_id')

check "instructions include the 'What the user is reading right now' block" "$(echo "$init" | j "j.result.instructions.includes('What the user is reading right now') && j.result.instructions.includes('get_current_reading')")"
crl=$(mcp "$CR" '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
check "tools/list has get_current_reading (read-only annotations) for a read_only agent" "$(echo "$crl" | j "(t => !!t && t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false && t.annotations.title === 'Get Current Reading')(j.result.tools.find(t => t.name === 'get_current_reading'))")"
g0=$(call "$CR" get_current_reading '{}')
check "current reading: no linked device has shared yet → status none" "$(echo "$g0" | j "($CUR).status === 'none' && ($CUR).note.includes('Ask which passage')")" "$g0"

# -- link flow over HTTP
ls=$(app POST /app/v1/link/start "" "{\"device_id\":\"$DEV_ID\",\"device_label\":\"  Smoke iPhone \"}")
CODE=$(echo "$ls" | j 'j.code || ""'); PT=$(echo "$ls" | j 'j.poll_token || ""')
check "link/start → XXXX-XXXX code, poll_token, verification_url, expires_in 600, interval 3" "$(echo "$ls" | j "/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/.test(j.code) && /^[A-Za-z0-9_-]{43}$/.test(j.poll_token) && j.verification_url === '$BASE/link?code=' + j.code && j.expires_in === 600 && j.interval === 3")" "$ls"
check "link/start rejects a bad device_id / empty label → 400" "$([ "$(appc POST /app/v1/link/start "" '{"device_id":"has space","device_label":"x"}')" = 400 ] && [ "$(appc POST /app/v1/link/start "" '{"device_id":"ok","device_label":"   "}')" = 400 ] && echo true)"
p0=$(app POST /app/v1/link/poll "" "{\"code\":\"$CODE\",\"poll_token\":\"$PT\"}")
check "link/poll before approval → pending" "$(echo "$p0" | j "j.status === 'pending' && Object.keys(j).length === 1")" "$p0"
lp=$(curl -s -c "$LJAR" -b "$LJAR" "$BASE/link?code=$CODE")
check "GET /link?code (signed out) → sign-in stub that returns to /link" "$(echo "$lp" | grep -q 'action="/authorize/sign-in"' && echo "$lp" | grep -q "name=\"link_code\" value=\"$CODE\"" && echo "$lp" | grep -q 'Sign in to link this device' && echo true)"
curl -s -o /dev/null -D "$TMP/hsi" -c "$LJAR" -b "$LJAR" -X POST "$BASE/authorize/sign-in" --data-urlencode "password=$DEMO_PASSWORD" --data-urlencode "link_code=$CODE"
loc=$(grep -i '^location:' "$TMP/hsi" | tr -d '\r' | sed 's/^[Ll]ocation: //')
check "sign-in (link) → 303 back to /link?code=…; session cookie set for /authorize and /link (HttpOnly, SameSite=Lax)" "$([ "$loc" = "/link?code=$CODE" ] && grep -i '^set-cookie:' "$TMP/hsi" | grep -q 'Path=/link; HttpOnly; SameSite=Lax' && grep -i '^set-cookie:' "$TMP/hsi" | grep -q 'Path=/authorize; HttpOnly' && echo true)" "$loc"
apg=$(curl -s -c "$LJAR" -b "$LJAR" "$BASE$loc")
CSRF=$(echo "$apg" | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -1)
check "approval page names the device, shows the code, says what's shared and never notes/text" "$(echo "$apg" | grep -q 'Link this device to Bible CLI: Smoke iPhone' && echo "$apg" | grep -q "$CODE" && echo "$apg" | grep -q 'Never shared:</strong> your notes, highlights or the verse text' && [ -n "$CSRF" ] && echo true)"
code=$(curl -s -o /dev/null -w '%{http_code}' -c "$LJAR" -b "$LJAR" -X POST "$BASE/link" --data-urlencode "code=$CODE" --data-urlencode "decision=approve" --data-urlencode "csrf=forged$CSRF")
code2=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/link" --data-urlencode "code=$CODE" --data-urlencode "decision=approve" --data-urlencode "csrf=$CSRF")
still=$(app POST /app/v1/link/poll "" "{\"code\":\"$CODE\",\"poll_token\":\"$PT\"}" | j "j.status")
check "POST /link with a bad CSRF token → 403; without the session cookie → 401; link stays pending" "$([ "$code" = 403 ] && [ "$code2" = 401 ] && [ "$still" = pending ] && echo true)" "$code $code2 $still"
done=$(curl -s -c "$LJAR" -b "$LJAR" -X POST "$BASE/link" --data-urlencode "code=$CODE" --data-urlencode "decision=approve" --data-urlencode "csrf=$CSRF")
check "approve with the CSRF token → 'Device linked' page" "$(echo "$done" | grep -q '<h1>Device linked</h1>' && echo true)"
pw=$(app POST /app/v1/link/poll "" "{\"code\":\"$CODE\",\"poll_token\":\"wrong-poll-token\"}")
check "link/poll with a wrong poll_token → pending, no token, no state leaked" "$(echo "$pw" | j "j.status === 'pending' && Object.keys(j).length === 1")" "$pw"
p1=$(app POST /app/v1/link/poll "" "{\"code\":\"$(echo "$CODE" | tr 'A-Z' 'a-z')\",\"poll_token\":\"$PT\"}")
DT=$(echo "$p1" | j 'j.device_token || ""')
check "link/poll after approval → approved with a bcli_dev_ token (once), device_id, user_display" "$(echo "$p1" | j "j.status === 'approved' && /^bcli_dev_[A-Za-z0-9_-]+_[A-Za-z0-9_-]{43}$/.test(j.device_token) && j.device_id === '$DEV_ID' && j.user_display === 'Demo account'")" "$p1"
p2=$(app POST /app/v1/link/poll "" "{\"code\":\"$CODE\",\"poll_token\":\"$PT\"}")
DT_B=$(echo "$p2" | j 'j.device_token || ""')
check "link/poll again (e.g. the first response was lost) → a fresh token; the previous one is revoked" "$([ -n "$DT_B" ] && [ "$DT_B" != "$DT" ] && [ "$(appc GET /app/v1/status "$DT")" = 401 ] && [ "$(appc GET /app/v1/status "$DT_B")" = 200 ] && echo true)" "$p2"
DT="$DT_B"
code=$(curl -s -o "$TMP/used" -w '%{http_code}' -b "$LJAR" "$BASE/link?code=$CODE")
check "GET /link with a used code → 409 'already used' page" "$([ "$code" = 409 ] && grep -q 'already used' "$TMP/used" && echo true)" "got $code"
code=$(curl -s -o "$TMP/unk" -w '%{http_code}' -b "$LJAR" "$BASE/link?code=ZZZZ-ZZZZ")
check "GET /link with an unknown code → 404 friendly expired page" "$([ "$code" = 404 ] && grep -q 'This code has expired' "$TMP/unk" && echo true)" "got $code"
ex1=$(app POST /app/v1/link/start "" '{"device_id":"smoke-expiring","device_label":"Old phone"}'); EXC=$(echo "$ex1" | j 'j.code'); EXP=$(echo "$ex1" | j 'j.poll_token')
dev POST /dev/link/expire "{\"code\":\"$EXC\"}" >/dev/null
code=$(curl -s -o "$TMP/exp" -w '%{http_code}' -b "$LJAR" "$BASE/link?code=$EXC")
exs=$(app POST /app/v1/link/poll "" "{\"code\":\"$EXC\",\"poll_token\":\"$EXP\"}" | j "j.status")
check "expired code: GET /link → 404 expired page; poll → expired" "$([ "$code" = 404 ] && grep -q 'This code has expired' "$TMP/exp" && [ "$exs" = expired ] && echo true)" "got $code $exs"
entry=$(curl -s "$BASE/link"); code=$(curl -s -o "$TMP/badc" -w '%{http_code}' "$BASE/link?code=nope")
check "GET /link without a code → code entry form; malformed code → 400 with a hint" "$(echo "$entry" | grep -q 'name="code"' && [ "$code" = 400 ] && grep -q 'like K7QF-2M9X' "$TMP/badc" && echo true)" "got $code"
cn=$(app POST /app/v1/link/start "" '{"device_id":"smoke-cancel","device_label":"Not mine"}'); CNC=$(echo "$cn" | j 'j.code'); CNP=$(echo "$cn" | j 'j.poll_token')
CNCSRF=$(curl -s -b "$LJAR" "$BASE/link?code=$CNC" | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -1)
cnp=$(curl -s -b "$LJAR" -X POST "$BASE/link" --data-urlencode "code=$CNC" --data-urlencode "decision=cancel" --data-urlencode "csrf=$CNCSRF")
cns=$(app POST /app/v1/link/poll "" "{\"code\":\"$CNC\",\"poll_token\":\"$CNP\"}" | j "j.status")
check "Cancel on the approval page → 'Not linked'; poll → denied" "$(echo "$cnp" | grep -q 'Not linked' && [ "$cns" = denied ] && echo true)" "$cns"

# -- credential separation
code=$(curl -s -o /dev/null -D "$TMP/hdm" -w '%{http_code}' -X POST "$BASE/mcp" -H "Authorization: Bearer $DT" -H 'Content-Type: application/json' -d "$INIT")
check "device token on /mcp → 401 (same contract)" "$([ "$code" = 401 ] && grep -qiF "$EXPECT_RM" "$TMP/hdm" && echo true)" "got $code"
check "PAT on /app/v1/status → 401" "$([ "$(appc GET /app/v1/status "$CR")" = 401 ] && echo true)"
check "OAuth access token on /app/v1/status → 401" "$([ "$(appc GET /app/v1/status "$AT2")" = 401 ] && echo true)"
check "no credential on /app/v1/status, reading-context, unlink → 401" "$([ "$(appc GET /app/v1/status "")" = 401 ] && [ "$(appc PUT /app/v1/reading-context "" "$(mkctx '{seq:1}')")" = 401 ] && [ "$(appc POST /app/v1/unlink "")" = 401 ] && echo true)"
st=$(app GET /app/v1/status "$DT")
check "GET /app/v1/status → DeviceStatus (device, label trimmed, sharing false, nothing received)" "$(echo "$st" | j "j.user_display === 'Demo account' && j.device_id === '$DEV_ID' && j.device_label === 'Smoke iPhone' && j.sharing === false && j.last_received_at === null")" "$st"

# -- reading context
pu=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:10, selected:[{start:43015004,end:43015005}]}')")
check "PUT reading-context (John 15, 4–5 selected) → accepted" "$(echo "$pu" | j "j.ok === true && j.accepted === true && typeof j.received_at === 'number'")" "$pu"
g1=$(call "$CR" get_current_reading '{}')
check "agent get_current_reading → live John 15 (BSB), selected John 15:4–5, device_label, note" "$(echo "$g1" | j "(c => c.status === 'live' && c.ref === 'John 15' && c.book === 43 && c.book_name === 'John' && c.chapter === 15 && c.translation === 'BSB' && JSON.stringify(c.selected) === '[\"John 15:4–5\"]' && c.device_label === 'Smoke iPhone' && c.stale === false && c.age_seconds <= 5 && c.app_state === 'foreground' && c.note === 'User is reading John 15 (BSB) right now and selected John 15:4–5.')($CUR)")" "$(echo "$g1" | head -c 600)"
check "…with no verse text, notes or device id in the response" "$(echo "$g1" | j "!/vine|branches|abide/i.test(JSON.stringify(j)) && !JSON.stringify(j).includes('$DEV_ID') && !('device_id' in ($CUR))")"
st=$(app GET /app/v1/status "$DT")
check "status after PUT → sharing true, last_received_at set" "$(echo "$st" | j "j.sharing === true && typeof j.last_received_at === 'number'")" "$st"
oo=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:5, book:1, chapter:1}')")
g2=$(call "$CR" get_current_reading '{}')
check "out-of-order PUT (lower seq) → accepted:false, agent still sees John 15" "$(echo "$oo" | j "j.ok === true && j.accepted === false" | grep -q true && echo "$g2" | j "($CUR).ref === 'John 15'")" "$oo"
nv=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:11, book:45, chapter:8, translation:"KJV"}')")
g3=$(call "$CR" get_current_reading '{}')
check "navigation PUT (seq 11, Romans 8 KJV) → agent ref Romans 8, nothing selected" "$(echo "$nv" | j "j.accepted === true" | grep -q true && echo "$g3" | j "(c => c.status === 'live' && c.ref === 'Romans 8' && c.translation === 'KJV' && c.selected.length === 0 && c.note === 'User is reading Romans 8 (KJV) right now.')($CUR)")" "$(echo "$g3" | head -c 400)"

v1=$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:100, chapter:22}')")
check "validation: chapter out of range (John 22) → 400 naming the limit" "$([ "$v1" = 400 ] && grep -q '1-21 for John' "$TMP/app" && echo true)" "$v1 $(cat "$TMP/app")"
v2=$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:100, selected:[{start:43016001,end:43016002}]}')")
check "validation: selection outside the chapter → 400" "$([ "$v2" = 400 ] && grep -q 'outside John 15' "$TMP/app" && echo true)" "$v2 $(cat "$TMP/app")"
v3=$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:100, book:19, chapter:119, selected:[{start:19119001,end:19119051}]}')")
check "validation: more than 50 selected verses → 400" "$([ "$v3" = 400 ] && grep -q 'limit is 50' "$TMP/app" && echo true)" "$v3 $(cat "$TMP/app")"
v4=$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:100}' other-device)")
check "validation: device_id ≠ the token's device → 403" "$([ "$v4" = 403 ] && grep -q "doesn't match" "$TMP/app" && echo true)" "$v4 $(cat "$TMP/app")"
v5=$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:100, opened_at: now + 2*86400000, seen_at: now + 2*86400000}')")
check "validation: timestamps more than a day in the future → 400" "$([ "$v5" = 400 ] && grep -q 'a day ahead' "$TMP/app" && echo true)" "$v5 $(cat "$TMP/app")"
v6=$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:100, translation:"NIV", app_state:"asleep"}')")
v7=$(appc PUT /app/v1/reading-context "$DT" 'not json')
v8=$(appc PUT /app/v1/reading-context "$DT" "$(node -e 'process.stdout.write(JSON.stringify({pad: "x".repeat(9000)}))')")
check "validation: bad translation → 400; non-JSON → 400; body > 8 KB → 413" "$([ "$v6" = 400 ] && [ "$v7" = 400 ] && [ "$v8" = 413 ] && echo true)" "$v6 $v7 $v8"
g4=$(call "$CR" get_current_reading '{}')
check "…rejected updates change nothing (agent still sees Romans 8)" "$(echo "$g4" | j "($CUR).ref === 'Romans 8'")"

sl=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:12, opened_at: now - 12*60000, seen_at: now - 11*60000}')")
g5=$(call "$CR" get_current_reading '{}')
check "stale: PUT seen 11 min ago (seq 12) → accepted; agent status stale with a confirm-first note" "$(echo "$sl" | j "j.accepted === true" | grep -q true && echo "$g5" | j "(c => c.status === 'stale' && c.stale === true && c.age_seconds >= 660 && c.ref === 'John 15' && c.note.includes('Last seen 11 minutes ago') && c.note.includes('confirm with the user'))($CUR)")" "$(echo "$g5" | head -c 400)"
dl=$(appc DELETE /app/v1/reading-context "$DT" '{"seq":20}')
g6=$(call "$CR" get_current_reading '{}')
st=$(app GET /app/v1/status "$DT")
check "DELETE reading-context → ok; agent sees off; status sharing false" "$([ "$dl" = 200 ] && echo "$g6" | j "(c => c.status === 'off' && c.note.includes('turned off sharing what they read') && !c.ref)($CUR)" | grep -q true && echo "$st" | j "j.sharing === false && j.last_received_at === null")" "$dl $(echo "$g6" | head -c 300)"
lt=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:15}')")
g7=$(call "$CR" get_current_reading '{}')
check "a delayed PUT older than the DELETE's seq → accepted:false; sharing stays off" "$(echo "$lt" | j "j.accepted === false" | grep -q true && echo "$g7" | j "($CUR).status === 'off'")" "$lt"
pa=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:21, book:19, chapter:23, selected:[{start:19023001,end:19023001}]}')")
g8=$(call "$CR" get_current_reading '{}')
check "PUT again (seq 21, Psalm 23:1) → live again" "$(echo "$pa" | j "j.accepted === true" | grep -q true && echo "$g8" | j "(c => c.status === 'live' && c.ref === 'Psalms 23' && c.selected[0] === 'Psalms 23:1')($CUR)")" "$(echo "$g8" | head -c 300)"
rc=$(call "$CR" get_reading_context '{}')
check "get_reading_context includes current (same object) + its existing fields" "$(echo "$rc" | j "(s => s.current && s.current.status === 'live' && s.current.ref === 'Psalms 23' && s.current.device_label === 'Smoke iPhone' && Array.isArray(s.recent_chapters) && 'position' in s && Array.isArray(s.active_plans))($CUR)")" "$(echo "$rc" | head -c 400)"

dev POST /dev/consent '{"granted":false}' >/dev/null
nc=$(call "$CR" get_current_reading '{}')
check "without consent → get_current_reading consent_needed" "$(echo "$nc" | j "j.result.isError === false && ($CUR).status === 'consent_needed' && !JSON.stringify(j).includes('Psalms')")" "$nc"
np=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:22, book:19, chapter:23}')"); st=$(app GET /app/v1/status "$DT")
check "…and the page isn't kept: withdrawing cleared it, and a new one is accepted:false" "$(echo "$np" | j "j.ok === true && j.accepted === false" | grep -q true && echo "$st" | j "j.last_received_at === null")" "$np $st"
dev POST /dev/consent '{"granted":true}' >/dev/null
nr=$(call "$CR" get_current_reading '{}')
check "…agreeing again doesn't bring the old page back" "$(echo "$nr" | j "($CUR).status === 'none' && !JSON.stringify(j).includes('Psalms')")" "$nr"
np=$(app PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:23, book:19, chapter:23, selected:[{start:19023001,end:19023001}]}')")
check "…the phone sends it again once you've agreed → accepted" "$(echo "$np" | j "j.accepted === true")" "$np"
dev POST "/dev/agents/$CR_AGENT/data-access" '{"current_reading":false}' >/dev/null
ao=$(call "$CR" get_current_reading '{}'); rco=$(call "$CR" get_reading_context '{}')
check "data_access.current_reading off → access_off; get_reading_context current null" "$(echo "$ao" | j "($CUR).status === 'access_off' && ($CUR).message.includes('current-reading') && !JSON.stringify(j).includes('Psalms')" | grep -q true && echo "$rco" | j "($CUR).current === null && !JSON.stringify(j).includes('Psalms')")" "$(echo "$ao" | head -c 300)"
dev POST "/dev/agents/$CR_AGENT/data-access" '{"current_reading":true}' >/dev/null

# -- isolation: a second user
u2t=$(dev POST /dev/tokens "{\"name\":\"Smoke user 2 agent\",\"mode\":\"read_only\",\"user_id\":\"$U2\"}"); U2T=$(echo "$u2t" | j 'j.token'); U2A=$(echo "$u2t" | j 'j.agent_id')
dev POST /dev/consent "{\"granted\":true,\"user_id\":\"$U2\"}" >/dev/null
i1=$(call "$U2T" get_current_reading '{}')
check "ISOLATION: user 2's agent sees none (not user 1's live context)" "$(echo "$i1" | j "($CUR).status === 'none' && !JSON.stringify(j).includes('Psalms') && !JSON.stringify(j).includes('Smoke iPhone')")" "$i1"
u2d=$(dev POST /dev/devices "{\"user_id\":\"$U2\",\"device_id\":\"$DEV_ID\",\"device_label\":\"U2 iPad\"}"); DT2=$(echo "$u2d" | j 'j.device_token')
st2=$(app GET /app/v1/status "$DT2")
check "ISOLATION: user 2's device token (same device_id) sees only user 2's status" "$(echo "$st2" | j "j.user_display === 'Dev user $U2' && j.device_label === 'U2 iPad' && j.sharing === false")" "$st2"
FORGED="bcli_dev_$(node -e 'process.stdout.write(Buffer.from("usr_demo").toString("base64url"))')_${DT2: -43}"
check "ISOLATION: user 2's token re-pointed at user 1 → 401 on status and PUT" "$([ "$(appc GET /app/v1/status "$FORGED")" = 401 ] && [ "$(appc PUT /app/v1/reading-context "$FORGED" "$(mkctx '{seq:999, book:1, chapter:1}')")" = 401 ] && echo true)"
app PUT /app/v1/reading-context "$DT2" "$(mkctx '{seq:1, book:1, chapter:1, device_label:"U2 iPad"}')" >/dev/null
i2=$(call "$U2T" get_current_reading '{}'); i3=$(call "$CR" get_current_reading '{}')
check "ISOLATION: user 2's PUT shows to user 2's agent only; user 1 still sees Psalm 23" "$(echo "$i2" | j "($CUR).ref === 'Genesis 1' && ($CUR).device_label === 'U2 iPad'" | grep -q true && echo "$i3" | j "($CUR).ref === 'Psalms 23' && ($CUR).device_label === 'Smoke iPhone'")" "$(echo "$i2" | head -c 200) | $(echo "$i3" | head -c 200)"

# -- relink the same device_id (full HTTP flow) revokes the old token
rl=$(app POST /app/v1/link/start "" "{\"device_id\":\"$DEV_ID\",\"device_label\":\"Smoke iPhone\"}"); RLC=$(echo "$rl" | j 'j.code'); RLP=$(echo "$rl" | j 'j.poll_token')
RLCSRF=$(curl -s -b "$LJAR" "$BASE/link?code=$RLC" | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -1)
curl -s -o /dev/null -b "$LJAR" -X POST "$BASE/link" --data-urlencode "code=$RLC" --data-urlencode "decision=approve" --data-urlencode "csrf=$RLCSRF"
DT_NEW=$(app POST /app/v1/link/poll "" "{\"code\":\"$RLC\",\"poll_token\":\"$RLP\"}" | j 'j.device_token || ""')
check "relink same device_id → new token works, old token 401; old context cleared" "$([ -n "$DT_NEW" ] && [ "$DT_NEW" != "$DT" ] && [ "$(appc GET /app/v1/status "$DT_NEW")" = 200 ] && [ "$(appc GET /app/v1/status "$DT")" = 401 ] && [ "$(appc PUT /app/v1/reading-context "$DT" "$(mkctx '{seq:1000}')")" = 401 ] && call "$CR" get_current_reading '{}' | j "($CUR).status === 'none'" | grep -q true && echo true)"

# -- unlink
app PUT /app/v1/reading-context "$DT_NEW" "$(mkctx '{seq:1}')" >/dev/null
ul=$(appc POST /app/v1/unlink "$DT_NEW")
g9=$(call "$CR" get_current_reading '{}')
check "unlink → ok; the token then gets 401 and the agent no longer sees its context" "$([ "$ul" = 200 ] && [ "$(appc GET /app/v1/status "$DT_NEW")" = 401 ] && [ "$(appc PUT /app/v1/reading-context "$DT_NEW" "$(mkctx '{seq:2}')")" = 401 ] && echo "$g9" | j "($CUR).status === 'none' && !($CUR).ref" | grep -q true && echo true)" "$ul $(echo "$g9" | head -c 200)"
# --- hint MAC + consent synced from the device (parent additions)
md=$(dev POST /dev/devices '{"device_id":"smoke-consent-dev","device_label":"Consent Phone"}')
DT3=$(echo "$md" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).device_token||"")}catch{}})')
FORGED_HINT=$(node -e 'const t=process.argv[1];const m=/^bcli_dev_(.+)_([A-Za-z0-9_-]{22})_([A-Za-z0-9_-]{43})$/.exec(t);const h=Buffer.from("usr_victim").toString("base64url");process.stdout.write(m?`bcli_dev_${h}_${m[2]}_${m[3]}`:"x")' "$DT3")
check "device token is bcli_dev_<hint>_<mac22>_<rand43>" "$(echo "$DT3" | grep -qE '^bcli_dev_[A-Za-z0-9_-]+_[A-Za-z0-9_-]{22}_[A-Za-z0-9_-]{43}$' && echo true)" "$DT3"
check "forged routing hint (another user id, same mac+random) → 401 before reaching any store" "$([ "$(appc GET /app/v1/status "$FORGED_HINT")" = 401 ] && echo true)"
dev POST /dev/consent '{"granted":false}' >/dev/null
gc0=$(call "$CR" get_current_reading '{}')
cs1=$(appc PUT /app/v1/consent "$DT3" '{"granted":true,"text_version":"v1-2026-11","at":1}')
gc1=$(call "$CR" get_current_reading '{}')
check "a device token can NOT grant account consent (phishable codes) → 403 confirm_on_web; still consent_needed" "$(echo "$gc0" | grep -q consent_needed && [ "$cs1" = 403 ] && grep -q confirm_on_web "$TMP/app" && echo "$gc1" | grep -q consent_needed && echo true)" "$cs1 $(cat "$TMP/app")"
# grant via the signed-in link approval page (unticked box, ticked by the user)
lsc=$(app POST /app/v1/link/start "" '{"device_id":"smoke-consent-link","device_label":"Consent Link"}')
CC=$(echo "$lsc" | j 'j.code || ""')
CCSRF=$(curl -s -b "$LJAR" "$BASE/link?code=$CC" | sed -n 's/.*name="csrf" value="\([^"]*\)".*/\1/p' | head -1)
apc=$(curl -s -b "$LJAR" "$BASE/link?code=$CC")
check "approval page offers an UNTICKED consent box" "$(echo "$apc" | grep -q 'name="allow_personal_data" value="1"' && ! echo "$apc" | grep -q 'allow_personal_data" value="1" checked' && echo true)"
curl -s -o /dev/null -c "$LJAR" -b "$LJAR" -X POST "$BASE/link" --data-urlencode "code=$CC" --data-urlencode "decision=approve" --data-urlencode "csrf=$CCSRF" --data-urlencode "allow_personal_data=1"
gc2=$(call "$CR" get_current_reading '{}')
cs2=$(appc PUT /app/v1/consent "$DT3" '{"granted":false,"text_version":"v1-2026-11","at":2}')
gc3=$(call "$CR" get_current_reading '{}')
check "consent granted on the signed-in approval page → agent reads allowed; device withdraws → consent_needed" "$(! echo "$gc2" | grep -q consent_needed && [ "$cs2" = 200 ] && echo "$gc3" | grep -q consent_needed && echo true)" "$cs2 $(echo "$gc2" | head -c 160)"
check "PUT /app/v1/consent validates its body; PAT can't call it" "$([ "$(appc PUT /app/v1/consent "$DT3" '{"granted":"yes"}')" = 400 ] && [ "$(appc PUT /app/v1/consent "$CR" '{"granted":true,"text_version":"v1","at":1}')" = 401 ] && echo true)"
# clock skew: a fast device clock is clamped to server time, not rejected
sk=$(appc PUT /app/v1/reading-context "$DT3" "$(mkctx '{seq: Date.now()+5, opened_at: now + 9*60000, seen_at: now + 10*60000}' smoke-consent-dev)")
check "fast device clock (10 min ahead) → accepted and clamped (never looks fresher than now)" "$([ "$sk" = 200 ] && echo true)" "$sk $(cat "$TMP/app")"
dev POST /dev/consent '{"granted":true}' >/dev/null
dv=$(dev GET /dev/agents)
check "activity log: get_current_reading logged as tool + status only (no refs, labels or device ids)" "$(echo "$dv" | j "j.activity.some(a => a.tool === 'get_current_reading' && a.status === 'ok') && j.activity.some(a => a.tool === 'get_current_reading' && a.status === 'consent_needed') && j.activity.some(a => a.tool === 'get_current_reading' && a.status === 'access_off') && !/Psalms|Romans|John 15|Smoke iPhone|$DEV_ID/.test(JSON.stringify(j.activity))")"

# ------------------------------------------------------------ the phone is the key
# A private account made by a phone, an agent it lets in, and everything it can then see and do.
nac=$(app POST /app/v1/account "" "{\"device_id\":\"smoke-owner\",\"device_label\":\"Owner iPhone\"}")
OT=$(echo "$nac" | j 'j.device_token || ""')
check "account: made from the phone alone → device token, no name or email" "$(echo "$nac" | j "/^bcli_dev_/.test(j.device_token) && /^Private account ·[0-9A-Z]{4}$/.test(j.user_display)")" "$nac"
st=$(app GET /app/v1/status "$OT")
check "account: status says this phone owns it, with consent still off" "$(echo "$st" | j "j.owner === true && j.consent === false")" "$st"
check "account: a bad body → 400" "$([ "$(appc POST /app/v1/account "" '{"device_id":"has space"}')" = 400 ] && echo true)"

PJAR="$TMP/phonejar"
# begin → opens /authorize as a browser would; sets PCODE PWAIT PHANDLE PNUM
begin() {
  curl -s -c "$PJAR" -b "$PJAR" -D "$TMP/hpage" -A 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' "$BASE/authorize?$Q" >"$TMP/ppage"
  PCODE=$(sed -n 's/.*name="code" value="\([^"]*\)".*/\1/p' "$TMP/ppage" | head -1)
  PWAIT=$(sed -n 's/.*name="wait" value="\([^"]*\)".*/\1/p' "$TMP/ppage" | head -1)
  PHANDLE=$(sed -n 's/.*name="handle" value="\([^"]*\)".*/\1/p' "$TMP/ppage" | head -1)
  PNUM=$(sed -n 's/.*<b id="number">\([0-9]*\)<\/b>.*/\1/p' "$TMP/ppage" | head -1)
}
wait_state() { curl -s -X POST "$BASE/authorize/wait" -H 'Content-Type: application/json' -d "{\"code\":\"$PCODE\",\"wait\":\"$1\"}" | j 'j.status'; }
finish() { curl -s -c "$PJAR" -b "$PJAR" -X POST "$BASE/authorize/finish" -H 'Accept: application/json' --data-urlencode "code=$PCODE" --data-urlencode "wait=$PWAIT" --data-urlencode "handle=$PHANDLE"; }
begin
check "connect: /authorize asks the phone: a code, a QR code, a number and a button for the app" "$([ -n "$PCODE" ] && [ -n "$PWAIT" ] && [ -n "$PNUM" ] && grep -q '<svg' "$TMP/ppage" && grep -q "biblecli://approve?code=$PCODE" "$TMP/ppage" && echo true)" "$PCODE $PNUM"
check "connect: the page runs only its own script and can't be framed" "$(grep -i '^content-security-policy:' "$TMP/hpage" | grep -q "script-src 'nonce-" && grep -i '^content-security-policy:' "$TMP/hpage" | grep -q "frame-ancestors 'none'" && echo true)"
check "connect: /connect?code= (the QR code) opens the app" "$(curl -s "$BASE/connect?code=$PCODE" | grep -q "biblecli://approve?code=$PCODE" && echo true)"
check "connect: waiting before the phone answers → pending; a wrong wait token learns nothing" "$([ "$(wait_state "$PWAIT")" = pending ] && [ "$(wait_state wrong)" = pending ] && echo true)"
early=$(finish)
check "connect: finishing early is refused" "$(echo "$early" | j "!!j.error && !j.redirect_to")" "$early"
vw=$(app GET "/app/v1/connect?code=$PCODE" "$OT")
check "connect: the phone sees who asks, from where, and three numbers with ours among them" "$(echo "$vw" | j "j.status === 'pending' && j.client_name === 'Smoke Test Client' && j.client_domain === null && j.loopback === true && j.started_from.startsWith('Chrome on Mac') && j.numbers.length === 3 && j.numbers.includes($PNUM)")" "$vw"
nod=$(dev POST /dev/devices '{"device_id":"smoke-not-owner","device_label":"Other"}' | j 'j.device_token')
no1=$(appc GET "/app/v1/connect?code=$PCODE" "$nod"); no2=$(appc POST /app/v1/connect "$nod" "{\"code\":\"$PCODE\",\"decision\":\"approve\",\"number\":$PNUM}")
check "connect: a linked device that isn't the owner's can't see or decide (403)" "$([ "$no1" = 403 ] && [ "$no2" = 403 ] && echo true)" "$no1 $no2"
nn=$(appc POST /app/v1/connect "$OT" "{\"code\":\"$PCODE\",\"decision\":\"approve\"}")
check "connect: approving without the number → 400 number_needed; still pending" "$([ "$nn" = 400 ] && grep -q number_needed "$TMP/app" && [ "$(wait_state "$PWAIT")" = pending ] && echo true)" "$nn $(cat "$TMP/app")"
okd=$(appc POST /app/v1/connect "$OT" "{\"code\":\"$PCODE\",\"decision\":\"approve\",\"number\":$PNUM,\"mode\":\"full\",\"data_access\":{\"notes\":false}}")
check "connect: the right number approves it" "$([ "$okd" = 200 ] && [ "$(wait_state "$PWAIT")" = approved ] && echo true)" "$okd $(cat "$TMP/app")"
twice=$(appc POST /app/v1/connect "$OT" "{\"code\":\"$PCODE\",\"decision\":\"deny\"}")
check "connect: it can't be decided twice (409)" "$([ "$twice" = 409 ] && echo true)" "$twice"
thief=$(curl -s -X POST "$BASE/authorize/finish" -H 'Accept: application/json' --data-urlencode "code=$PCODE" --data-urlencode "wait=$PWAIT" --data-urlencode "handle=$PHANDLE")
check "connect: another browser can't collect the approval" "$(echo "$thief" | j "!j.redirect_to")" "$thief"
fin=$(finish); PCB=$(echo "$fin" | j 'j.redirect_to || ""')
check "connect: the waiting page is sent back to the agent with a code and its state" "$(node -e 'const u=new URL(process.argv[1]);process.stdout.write(String(u.origin+u.pathname===process.argv[2]&&!!u.searchParams.get("code")&&u.searchParams.get("state")===process.argv[3]))' "$PCB" "$REDIRECT" "$STATE" 2>/dev/null)" "$fin"
again=$(finish)
check "connect: the approval is spent after one use" "$(echo "$again" | j "!j.redirect_to")" "$again"
ptok=$(curl -s -X POST "$BASE/token" -d grant_type=authorization_code --data-urlencode "code=$(node -e 'process.stdout.write(new URL(process.argv[1]).searchParams.get("code"))' "$PCB")" \
  --data-urlencode "client_id=$CLIENT_ID" --data-urlencode "redirect_uri=$REDIRECT" --data-urlencode "code_verifier=$VERIFIER" --data-urlencode "resource=$BASE/mcp")
OA=$(echo "$ptok" | j 'j.access_token || ""'); ORT=$(echo "$ptok" | j 'j.refresh_token || ""')
check "connect: the agent gets its tokens" "$([ -n "$OA" ] && [ -n "$ORT" ] && echo true)" "$ptok"

begin; wrong=$(app GET "/app/v1/connect?code=$PCODE" "$OT" | j "j.numbers.find(n => n !== $PNUM)")
wr=$(appc POST /app/v1/connect "$OT" "{\"code\":\"$PCODE\",\"decision\":\"approve\",\"number\":$wrong}")
retry=$(appc POST /app/v1/connect "$OT" "{\"code\":\"$PCODE\",\"decision\":\"approve\",\"number\":$PNUM}")
check "connect: one wrong number ends the request" "$([ "$wr" = 403 ] && [ "$retry" = 409 ] && [ "$(wait_state "$PWAIT")" = denied ] && echo true)" "$wr $retry"
den=$(finish)
check "connect: a refusal goes back to the agent as access_denied" "$(echo "$den" | j "j.redirect_to.includes('error=access_denied')")" "$den"
check "connect: an unknown code → 404" "$([ "$(appc GET '/app/v1/connect?code=ZZZZ-ZZZZ' "$OT")" = 404 ] && echo true)"

# -- what the phone sees of the agent
ag=$(app GET /app/v1/agents "$OT"); AGT=$(echo "$ag" | j 'j.agents[0] ? j.agents[0].id : ""')
check "agents: the phone lists it with the access it chose" "$(echo "$ag" | j "j.agents.length === 1 && j.agents[0].name === 'Smoke Test Client' && j.agents[0].kind === 'oauth' && j.agents[0].mode === 'full' && j.agents[0].data_access.notes === false && j.agents[0].data_access.highlights === true")" "$ag"
f0=$(app GET '/app/v1/feed?after=0&changes_after=0&wait=0' "$OT"); SEQ=$(echo "$f0" | j 'j.seq'); REV=$(echo "$f0" | j 'j.rev')
( sleep 1; call "$OA" save_note '{"text":"Saved while the phone waits.","refs":["John 15:4"]}' >"$TMP/late" ) &
t0=$(date +%s); f1=$(app GET "/app/v1/feed?after=$SEQ&changes_after=$REV&wait=15" "$OT"); t1=$(date +%s); wait
check "feed: a waiting phone hears about a save as it happens, with the note itself" "$([ $((t1 - t0)) -lt 8 ] && echo "$f1" | j "j.activity.some(a => a.tool === 'save_note' && a.status === 'saved') && j.changes.some(c => c.type === 'note' && !c.gone && c.note.body_md === 'Saved while the phone waits.' && c.note.source.display_name === 'Smoke Test Client' && /^[0-9A-Z]{26}$/.test(c.id))" | grep -q true && echo true)" "$((t1 - t0))s $(echo "$f1" | head -c 400)"
check "feed: activity never holds content" "$(echo "$f1" | j "!JSON.stringify(j.activity).includes('phone waits')")"
NID=$(j "($SC).id" <"$TMP/late")

# -- sending something, and following it
sh=$(app POST /app/v1/shares "$OT" "{\"anchors\":[{\"start\":43015001,\"end\":43015011}],\"translation\":\"BSB\",\"question\":\"What does abide mean here?\",\"agent_id\":\"$AGT\"}"); SHR=$(echo "$sh" | j 'j.share ? j.share.id : ""')
check "share: sent, not picked up yet" "$(echo "$sh" | j "/^shr_/.test(j.share.id) && j.share.picked_up_at === null && j.share.refs[0] === 'John 15:1–11'")" "$sh"
gs=$(call "$OA" get_share "{\"id\":\"$SHR\"}")
check "share: the agent reads it, without consent to the rest" "$(echo "$gs" | j "($SC).share.question === 'What does abide mean here?' && ($SC).share.refs[0] === 'John 15:1–11'")" "$(echo "$gs" | head -c 300)"
call "$OA" passage '{"ref":"John 15:1-11"}' >/dev/null
call "$OA" save_research '{"title":"Abide in the vine","body_md":"OBSERVED: menō, ten times.","refs":["John 15:1-11"]}' >"$TMP/res"; RSC=$(j "($SC).id" <"$TMP/res")
sleep 1; ss=$(app GET "/app/v1/shares/$SHR" "$OT")
check "share: picked up → passage read → research saved, all visible to the phone" "$(echo "$ss" | j "j.share.picked_up_by.name === 'Smoke Test Client' && j.share.steps.some(s => s.tool === 'passage') && j.share.saved.some(s => s.id === '$RSC' && s.kind === 'research')")" "$(echo "$ss" | head -c 500)"
gin=$(call "$OA" get_inbox '{}')
check "share: get_inbox lists it too" "$(echo "$gin" | j "($SC).shares.some(s => s.id === '$SHR')")"
check "share: an empty one → 400; for an agent that isn't there → 404" "$([ "$(appc POST /app/v1/shares "$OT" '{"anchors":[],"translation":"BSB"}')" = 400 ] && [ "$(appc POST /app/v1/shares "$OT" '{"anchors":[],"translation":"BSB","question":"x","agent_id":"agt_none"}')" = 404 ] && echo true)"

# -- study data: only with consent, only what's allowed
hl='{"records":[{"type":"highlight","id":"h1","updated_at":1766000000000,"data":{"verse_start":43015004,"verse_end":43015005,"color_key":"amber","tags":["abide"]}},{"type":"legend","id":"legend","updated_at":1766000000000,"data":{"entries":[{"key":"amber","label":"Promise"}]}},{"type":"note","id":"n1","updated_at":1766000000000,"data":{"title":"Mine","body_md":"My own words.","type":"journal","anchors":[{"start":43015004,"end":43015004}],"created_at":1766000000000}},{"type":"question","id":"q1","updated_at":1766000000000,"data":{"text":"Who is the vine?","status":"inbox","anchors":[{"start":43015001,"end":43015001}],"position":1,"created_at":1766000000000}}]}'
s0=$(appc POST /app/v1/study "$OT" "$hl")
check "study: refused while consent is off" "$([ "$s0" = 403 ] && echo true)" "$s0 $(cat "$TMP/app")"
cg=$(appc PUT /app/v1/consent "$OT" '{"granted":true,"text_version":"smoke","at":1}')
check "consent: the account's own phone can give it" "$([ "$cg" = 200 ] && echo true)" "$cg $(cat "$TMP/app")"
s1=$(app POST /app/v1/study "$OT" "$hl")
lh=$(call "$OA" list_highlights '{"ref":"John 15"}')
check "study: the agent sees highlights with what the color means" "$(echo "$s1" | j "j.stored === 4" | grep -q true && echo "$lh" | j "($SC).highlights[0].ref === 'John 15:4–5' && ($SC).highlights[0].meaning === 'Promise' && ($SC).color_legend[0].label === 'Promise'")" "$s1 $(echo "$lh" | head -c 300)"
sn=$(call "$OA" search_notes '{}')
check "study: notes stay closed to this agent (switched off for it)" "$(echo "$sn" | j "($SC).status === 'access_off' && !JSON.stringify(j).includes('My own words')")" "$(echo "$sn" | head -c 200)"
pa=$(app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"notes":true},"name":"My Claude"}')
sn=$(call "$OA" search_notes '{}')
check "agents: switching notes on and renaming works at once" "$(echo "$pa" | j "j.agent.data_access.notes === true && j.agent.name === 'My Claude'" | grep -q true && echo "$sn" | j "($SC).notes.some(n => n.id === 'n1' && n.source.kind === 'user') && ($SC).notes.some(n => n.source.kind === 'agent')")" "$(echo "$sn" | head -c 300)"
lq=$(call "$OA" list_questions '{}')
check "study: a question written on the phone reaches the agent" "$(echo "$lq" | j "($SC).questions.some(q => q.text === 'Who is the vine?')")" "$(echo "$lq" | head -c 300)"
an=$(call "$OA" answer_question '{"id":"q1","answer":"Jesus says it of Himself.","refs":["John 15:1"]}')
app POST /app/v1/study "$OT" '{"records":[{"type":"question","id":"q1","updated_at":4766000000000,"data":{"text":"Who is the true vine?","status":"inbox","anchors":[{"start":43015001,"end":43015001}],"position":1,"created_at":1766000000000}}]}' >/dev/null
gq=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT")
check "study: an edit that crossed an agent's answer keeps both" "$(echo "$gq" | j "j.changes.some(c => c.type === 'question' && c.id === 'q1' && c.question.text === 'Who is the true vine?' && c.question.answer.body_md === 'Jesus says it of Himself.')")" "$(echo "$an" | head -c 300) $(echo "$gq" | head -c 300)"
aq=$(call "$OA" create_question '{"text":"What is the fruit?","refs":["John 15:5"]}' | j "($SC).question_id"); PQ=${aq#qst_}
qs=$(app POST /app/v1/shares "$OT" "{\"anchors\":[{\"start\":43015005,\"end\":43015005}],\"translation\":\"BSB\",\"question\":\"What is the fruit?\",\"question_id\":\"$PQ\"}")
qg=$(call "$OA" get_share "{\"id\":\"$(echo "$qs" | j 'j.share.id')\"}")
check "share: a question sent from the phone by its own id is one the agent can answer" "$([ "$PQ" != "$aq" ] && echo "$qs" | j "j.share.question_id === '$PQ'" | grep -q true && echo "$qg" | j "($SC).share.question_id === '$aq'")" "$qs $(echo "$qg" | head -c 300)"
check "share: a question the server doesn't have is still sent, without its id" "$(app POST /app/v1/shares "$OT" '{"anchors":[],"translation":"BSB","question":"Only on the phone","question_id":"nowhere"}' | j "/^shr_/.test(j.share.id) && j.share.question_id === null")"
app POST /app/v1/study "$OT" "{\"records\":[{\"type\":\"note\",\"id\":\"n1\",\"updated_at\":1766000000001,\"data\":null},{\"type\":\"note\",\"id\":\"${NID#nte_}\",\"updated_at\":1766000000001,\"data\":null}]}" >/dev/null
sn=$(call "$OA" search_notes '{}')
check "study: hiding a note takes it away from agents, theirs or yours" "$(echo "$sn" | j "($SC).count === 0")" "$(echo "$sn" | head -c 300)"

# -- changing what's there, when it's asked for
hi='{"highlights":[{"ref":"John 15:4","color":"sky"}]}'
c0=$(call "$OA" highlight "$hi")
app PUT /app/v1/consent "$OT" "{\"granted\":true,\"text_version\":\"$(node --input-type=module -e 'import { readFileSync } from "node:fs"; process.stdout.write(/CONSENT_TEXT_VERSION = .(.+?).;/.exec(readFileSync(process.argv[1], "utf8"))[1])' "$ROOT/../../packages/study/src/consent.ts")\",\"at\":2}" >/dev/null
c1=$(call "$OA" highlight "$hi"); CH=$(echo "$c1" | j "($SC).change_id")
check "changes: nothing's changed until you've agreed to wording that says it can be" "$(echo "$c0" | j "($SC).status === 'consent_needed' && ($SC).message.includes('new wording')" | grep -q true && echo "$c1" | j "($SC).status === 'saved' && ($SC).changed === 'Highlighted John 15:4' && /^edt_/.test('$CH')")" "$c0 $c1"
check "changes: the chat gets a card of it, with a view of its own to draw it" "$(echo "$c1" | j "(p => p.kind === 'change' && p.change.id === '$CH' && p.change.undo && p.change.passages[0].chapters[0].highlights[0].color === 'sky')(($SC).page) && ($SC).can_edit.colors.length === 5" | grep -q true && mcp "$OA" '{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"ui://bible-cli/change"}}' | j "j.result.contents[0].mimeType === 'text/html;profile=mcp-app'")" "$(echo "$c1" | cut -c1-600)"
lh=$(call "$OA" list_highlights '{"ref":"John 15"}'); ff=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT")
check "changes: the highlight is there, and every phone hears what it was before" "$(echo "$lh" | j "($SC).highlights.map(h => h.ref + ' ' + h.color).sort().join() === 'John 15:4 sky,John 15:5 amber'" | grep -q true && echo "$ff" | j "(c => c.id === '${CH#edt_}' && c.edit.op.do === 'highlight' && c.edit.op.at[0].color === 'sky' && c.edit.was.at[0].color === 'amber' && c.edit.source.display_name === 'My Claude')(j.changes.find(c => c.type === 'edit'))")" "$lh $(echo "$ff" | cut -c1-400)"
en=$(call "$OA" save_note '{"text":"First words.","refs":["John 15:6"]}' | j "($SC).id")
e1=$(call "$OA" edit_note "{\"id\":\"$en\",\"add\":\"More words.\"}"); e2=$(call "$OA" get_note "{\"id\":\"$en\"}")
check "changes: a note is added to, and nothing else in it moves" "$(echo "$e1" | j "($SC).status === 'saved' && ($SC).changed.startsWith('Added to')" | grep -q true && echo "$e2" | j "($SC).item.body_md === 'First words.\n\nMore words.'")" "$e1 $e2"
d1=$(call "$OA" delete_items "{\"ids\":[\"$en\"]}"); d2=$(call "$OA" get_note "{\"id\":\"$en\"}"); d3=$(call "$OA" undo_change '{}'); d4=$(call "$OA" get_note "{\"id\":\"$en\"}")
check "changes: deleted, it's gone for agents; undone, it's as it was" "$(echo "$d1" | j "($SC).message.includes('Recently Deleted')" | grep -q true && echo "$d2" | j "($SC).status === 'not_found'" | grep -q true && echo "$d3" | j "($SC).status === 'saved'" | grep -q true && echo "$d4" | j "($SC).item.body_md === 'First words.\n\nMore words.'")" "$d1 $d2 $d3 $d4"
g1=$(call "$OA" edit_folder "{\"folder\":\"Sermons\",\"add\":[\"$en\"]}"); g2=$(call "$OA" search_notes '{"folder":"sermons"}'); gf=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT"); g3=$(call "$OA" edit_folder '{"folder":"Sermons","delete":true}'); g4=$(call "$OA" get_note "{\"id\":\"$en\"}")
check "changes: a note goes in a folder, the phone hears of both, and deleting the folder leaves the note" "$(echo "$g1" | j "($SC).status === 'saved' && ($SC).changed.startsWith('Made a folder called “Sermons”')" | grep -q true && echo "$g2" | j "($SC).notes.map(n => n.id).join() === '$en' && ($SC).folders[0].name === 'Sermons'" | grep -q true && echo "$gf" | j "JSON.stringify(j.changes).includes('\"name\":\"Sermons\"')" | grep -q true && echo "$g3" | j "($SC).status === 'saved'" | grep -q true && echo "$g4" | j "($SC).item.body_md === 'First words.\n\nMore words.' && !JSON.stringify(($SC).item).includes('Sermons')")" "$g1 $g2 $g3 $g4"
app POST /app/v1/study "$OT" "{\"records\":[{\"type\":\"note\",\"id\":\"${en#nte_}\",\"updated_at\":$(node -p 'Date.now() + 1000'),\"data\":null,\"deleted\":true,\"erased\":true}]}" >/dev/null
check "changes: deleted for good on the phone, none of its words are left to send" "$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT" | j "!/First words|More words/.test(JSON.stringify(j))")"
app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"edits":false}}' >/dev/null; c2=$(call "$OA" undo_change "{\"change_id\":\"$CH\"}"); app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"edits":true},"mode":"approval"}' >/dev/null
c3=$(call "$OA" undo_change "{\"change_id\":\"$CH\"}"); c3i=$(echo "$c3" | j "($SC).change_id"); pc=$(app GET /app/v1/pending "$OT")
check "changes: switched off, they're refused; asked first, they wait, and the phone says what for" "$(echo "$c2" | j "($SC).status === 'access_off'" | grep -q true && echo "$c3" | j "($SC).status === 'pending_approval'" | grep -q true && echo "$pc" | j "(i => i.kind === 'edit' && i.title.startsWith('Undo') && i.body.length > 0)(j.items.find(i => i.id === '$c3i'))")" "$c2 $c3 $pc"
app POST "/app/v1/items/$c3i" "$OT" '{"action":"approve"}' >/dev/null
check "changes: a yes makes it, and the color is what it was" "$(call "$OA" list_highlights '{"ref":"John 15"}' | j "($SC).highlights.every(h => h.color === 'amber')")"

# -- opening something in the app they have in front of them
o0=$(call "$OA" open_in_app '{"ref":"John 15:4"}'); oa=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0&open=" "$OT"); OID=$(echo "$oa" | j 'j.open ? j.open.id : ""')
o1=$(app POST /app/v1/opening "$OT" "{\"id\":\"$OID\",\"how\":\"itself\"}"); o2=$(app POST /app/v1/opening "$OT" "{\"id\":\"$OID\",\"how\":\"tapped\"}"); ob=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0&open=$OID" "$OT")
check "opening: an agent that has to ask first can't move the app, and a tap can; after that nothing's left of it" "$(echo "$o0" | j "($SC).status === 'waiting' && ($SC).app_url.endsWith('/read/bsb/john/15/4')" | grep -q true && echo "$oa" | j "j.open.name === 'John 15:4' && j.open.go === false && j.open.agent === 'My Claude'" | grep -q true && echo "$o1" | j "!j.yours && j.still" | grep -q true && echo "$o2" | j "j.yours" | grep -q true && echo "$ob" | j "j.open === null")" "$o0 $oa $o1 $o2"
app PATCH "/app/v1/agents/$AGT" "$OT" '{"mode":"full"}' >/dev/null
( for _ in 1 2 3 4; do w=$(app GET "/app/v1/feed?after=99999999&changes_after=99999999&wait=5&open=" "$OT"); i=$(echo "$w" | j 'j.open && j.open.go ? j.open.id : ""'); [ -n "$i" ] && { app POST /app/v1/opening "$OT" "{\"id\":\"$i\",\"how\":\"itself\"}" >/dev/null; break; }; done ) &
sleep 1; o3=$(call "$OA" open_in_app '{"ref":"John 15","listen":true}'); wait
check "opening: a phone that's open goes there while the agent waits, and the agent hears that it did" "$(echo "$o3" | j "($SC).status === 'opened' && ($SC).on === 'phone' && ($SC).app_url.endsWith('/john/15?listen=1')")" "$o3"
app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"open":false}}' >/dev/null; o4=$(call "$OA" open_in_app '{"ref":"John 15"}'); app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"open":true}}' >/dev/null
check "opening: switched off, it's refused" "$(echo "$o4" | j "($SC).status === 'access_off'")" "$o4"

# -- approvals, deleting
app PATCH "/app/v1/agents/$AGT" "$OT" '{"mode":"approval"}' >/dev/null
pn=$(call "$OA" save_note '{"text":"Please approve me.","refs":["John 15:7"]}' | j "($SC).id"); pr=$(call "$OA" save_note '{"text":"Turn me down.","refs":["John 15:8"]}' | j "($SC).id")
pe=$(app GET /app/v1/pending "$OT")
check "approvals: the phone sees what's waiting, in full" "$(echo "$pe" | j "j.items.length === 2 && j.items.some(i => i.id === '$pn' && i.body === 'Please approve me.' && i.agent_name === 'My Claude')")" "$(echo "$pe" | head -c 400)"
a1=$(appc POST "/app/v1/items/$pn" "$OT" '{"action":"approve"}'); a2=$(appc POST "/app/v1/items/$pr" "$OT" '{"action":"reject"}')
f2=$(app GET "/app/v1/feed?after=0&changes_after=$REV&wait=0" "$OT")
check "approvals: approved is saved and reaches the phone; turned down is gone" "$([ "$a1" = 200 ] && [ "$a2" = 200 ] && echo "$f2" | j "j.pending === 0 && j.changes.some(c => c.type === 'note' && c.note && c.note.body_md === 'Please approve me.') && !JSON.stringify(j).includes('Turn me down')")" "$a1 $a2 $(echo "$f2" | head -c 300)"
un=$(appc POST /app/v1/study "$OT" "{\"records\":[{\"type\":\"research\",\"id\":\"${RSC#rsc_}\",\"updated_at\":1766000000002,\"data\":null,\"deleted\":true}]}"); sr=$(call "$OA" search_research '{}')
check "deleting: the research is gone for the agent, and any other phone is told" "$([ "$un" = 200 ] && echo "$sr" | j "($SC).count === 0" | grep -q true && app GET "/app/v1/feed?after=0&changes_after=$REV&wait=0" "$OT" | j "j.changes.some(c => c.type === 'research' && c.gone === true)")" "$un"
dq=$(appc POST /app/v1/study "$OT" "{\"records\":[{\"type\":\"question\",\"id\":\"$PQ\",\"updated_at\":4766000000000,\"data\":null,\"deleted\":true}]}"); lq=$(call "$OA" list_questions '{}')
check "deleting: a question an agent asked is gone too" "$([ "$dq" = 200 ] && echo "$lq" | j "!JSON.stringify(j).includes('What is the fruit?')")" "$dq $(echo "$lq" | head -c 300)"
check "items: an unknown one → 404; an odd action → 400" "$([ "$(appc POST /app/v1/items/nte_none "$OT" '{"action":"approve"}')" = 404 ] && [ "$(appc POST "/app/v1/items/$pn" "$OT" '{"action":"explode"}')" = 400 ] && echo true)"

# -- live cards: APNS_HOST points at this stand-in for Apple, which keeps what it's sent
ADDR=$(printf 'ab%.0s' $(seq 40)); CARD=$(printf 'cd%.0s' $(seq 40)); APPLE="$(var APNS_HOST)"
check "live cards: hex addresses only, from a linked phone, which is told whether they're on" "$([ "$(appc PUT /app/v1/live "" "{\"start_token\":\"$ADDR\"}")" = 401 ] && [ "$(appc PUT /app/v1/live "$OT" '{"start_token":"../x"}')" = 400 ] && [ "$(appc PUT /app/v1/live "$OT" '{}')" = 400 ] && app GET /app/v1/status "$OT" | j "j.live === $([ -n "$(var APNS_KEY)" ] && echo true || echo false)")"
if [ -n "$APPLE" ]; then
  node -e '
    require("http").createServer((q, s) => { let b = ""; q.on("data", d => b += d).on("end", () => {
      const a = JSON.parse(b).aps;
      require("fs").appendFileSync(process.argv[2], JSON.stringify({ to: q.url.split("/").pop(), event: a.event, card: JSON.parse(a["content-state"].props), raw: b }) + "\n"); s.end();
    }); }).listen(+process.argv[1]);' "${APPLE##*:}" "$TMP/apple" & APPLE_PID=$!
  # asked for before any card, and still waiting: what you decide about the next one mustn't get mixed up with it
  older=$(call "$OA" save_note '{"text":"From before.","refs":["John 15:5"]}' | j "($SC).id")
  sleep 1; app PUT /app/v1/live "$OT" "{\"start_token\":\"$ADDR\"}" >/dev/null
  call "$OA" list_highlights '{"tag":"zebra"}' >/dev/null; call "$OA" get_inbox '{}' >/dev/null
  # a phone only has an address for a card once that card has started, however long a busy computer takes over it
  for _ in $(seq 40); do grep -qs '"event":"start"' "$TMP/apple" && break; sleep .25; done
  app PUT /app/v1/live "$OT" "{\"update_token\":\"$CARD\"}" >/dev/null
  lp=$(call "$OA" save_note '{"text":"Kept off the lock screen.","refs":["John 15:4"]}' | j "($SC).id"); sleep 4 # this agent asks first
  app POST "/app/v1/items/$lp" "$OT" '{"action":"approve"}' >/dev/null; sleep 4
  app POST "/app/v1/items/$older" "$OT" '{"action":"reject"}' >/dev/null
  lc=$(j 'j' <<<"[$(paste -sd, "$TMP/apple")]")
  check "live cards: one opens while the agent works, asks for your OK, and hears that you gave it" "$(echo "$lc" | j "j.map(p => p.event + ' ' + p.card.state).join() === 'start working,update waiting,update working' && j[0].to === '$ADDR' && j[0].card.steps >= 2 && j[1].to === '$CARD' && j[1].card.says === 'Waiting for your OK' && j[2].card.says === 'Saved a note'")" "$lc"
  check "live cards: nothing asked for or saved goes through Apple" "$(echo "$lc" | j "!/zebra|lock screen|John/.test(JSON.stringify(j))")"
  dl=$(appc DELETE /app/v1/live "$OT"); call "$OA" get_inbox '{}' >/dev/null; sleep 4
  check "live cards: turned off, nothing more is sent" "$([ "$dl" = 200 ] && [ "$(wc -l <"$TMP/apple" | tr -d ' ')" = 3 ] && echo true)" "$dl"
  kill "$APPLE_PID"; wait "$APPLE_PID" 2>/dev/null
fi

# -- prompts
pl=$(mcp "$OA" '{"jsonrpc":"2.0","id":1,"method":"prompts/list"}')
pg=$(mcp "$OA" '{"jsonrpc":"2.0","id":1,"method":"prompts/get","params":{"name":"prepare_a_group","arguments":{"passage":"Romans 8:1-17"}}}')
pm=$(mcp "$OA" '{"jsonrpc":"2.0","id":1,"method":"prompts/get","params":{"name":"prepare_a_group"}}')
check "prompts: listed, filled in, and a missing passage is named" "$(echo "$pl" | j "j.result.prompts.length === 10 && ['find_in_my_study', 'make_a_widget', 'make_a_plan', 'quiz_me', 'learn_a_verse'].every(n => j.result.prompts.some(p => p.name === n)) && j.result.prompts.some(p => p.name === 'make_a_report')" | grep -q true && echo "$pg" | j "j.result.messages[0].content.text.includes('Romans 8:1-17')" | grep -q true && echo "$pm" | j "j.error.code === -32602 && j.error.message.includes('passage')")" "$(echo "$pg" | head -c 300)"

# -- a widget for the home screen, from an agent that asks first
WG='{"name":"Morning","look":"sage","blocks":[{"type":"verse","ref":"jn 15:5","learn":true},{"type":"question","question_id":"q1"},{"type":"list","title":"Pray for","items":["Mom","The Kents"]}]}'
wt=$(mcp "$OA" '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
check "widgets: save_widget can be drawn in the chat, and says it saves" "$(echo "$wt" | j "(t => t._meta.ui.resourceUri === 'ui://bible-cli/report' && t.annotations.readOnlyHint === false)(j.result.tools.find(t => t.name === 'save_widget'))")"
w1=$(call "$OA" save_widget "$WG"); WID=$(echo "$w1" | j "($SC).id || ''")
check "widgets: the chat gets the design with its words filled in, and it waits for a yes" "$(echo "$w1" | j "(s => s.status === 'pending_approval' && s.app_url.endsWith('/app/widget/$WID') && s.widget.blocks[0].at.ref === 'John 15:5' && s.widget.blocks[0].learn === true && /vine/.test(s.words['43015005-43015005']) && s.questions.q1.text === 'Who is the true vine?' && s.widget.blocks[2].items.length === 2)($SC)")" "$(echo "$w1" | cut -c1-500)"
wp=$(app GET /app/v1/pending "$OT")
check "widgets: the phone sees the whole design, under the ids it uses itself" "$(echo "$wp" | j "(i => i.kind === 'widget' && i.title === 'Morning' && i.widget.look === 'sage' && i.widget.blocks[1].question_id === 'q1' && i.body.includes('John 15:5') && !i.blocks)(j.items.find(i => i.id === '$WID'))")" "$(echo "$wp" | cut -c1-500)"
app POST "/app/v1/items/$WID" "$OT" '{"action":"approve"}' >/dev/null; wf=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT")
check "widgets: once it's approved it reaches the phone" "$(echo "$wf" | j "(c => c.id === '${WID#wgt_}' && c.gone === false && c.widget.name === 'Morning' && c.widget.replaces === null && c.widget.blocks.length === 3)(j.changes.find(c => c.type === 'widget'))")" "$(echo "$wf" | cut -c1-300)"
w2=$(call "$OA" save_widget "{\"name\":\"Morning 2\",\"blocks\":[{\"type\":\"verse\",\"ref\":\"John 15:4\"}],\"replaces\":\"$WID\"}" | j "($SC).id || ''"); app POST "/app/v1/items/$w2" "$OT" '{"action":"approve"}' >/dev/null
wn=$(call "$OA" save_widget '{"name":"x","blocks":[{"type":"question"}],"replaces":"wgt_none"}')
check "widgets: a new version says which one it replaces; one that was never made is refused" "$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT" | j "j.changes.some(c => c.type === 'widget' && c.widget && c.widget.replaces === '${WID#wgt_}')" | grep -q true && echo "$wn" | j "j.result.isError === true && ($TEXT).includes('wgt_none')")" "$w2 $wn"
app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"questions":false}}' >/dev/null
w3=$(call "$OA" save_widget '{"name":"Asking","blocks":[{"type":"question"},{"type":"question","question_id":"q1"}]}'); w3i=$(echo "$w3" | j "($SC).id || ''")
check "widgets: an agent that may not read your questions isn't shown one in the drawing" "$(echo "$w3" | j "Object.values(($SC).questions).length === 2 && Object.values(($SC).questions).every(q => q.text) && !/true vine/.test(JSON.stringify(j))")" "$(echo "$w3" | cut -c1-500)"
app POST "/app/v1/items/$w3i" "$OT" '{"action":"reject"}' >/dev/null; app PATCH "/app/v1/agents/$AGT" "$OT" '{"data_access":{"questions":true}}' >/dev/null
WD='{"name":"Peace","blocks":[{"type":"verses","refs":["John 14:27","Isaiah 26:3","Philippians 4:7","Psalm 4:8","Colossians 3:15"]}]}'
w4=$(call "$OA" save_widget "$WD"); w4i=$(echo "$w4" | j "($SC).id || ''")
# yesterday's can come round again tomorrow, so which ones today calls for is worked out rather than counted
NEAR=$(node -e '
  import(process.argv[1]).then(({ turn }) => {
    const day = Math.floor(Date.now() / 864e5), all = ["43014027-43014027", "23026003-23026003", "50004007-50004007", "19004008-19004008", "51003015-51003015"];
    process.stdout.write(JSON.stringify([...new Set([day - 1, day, day + 1].map((d) => all[turn(all.length, d)]))].sort()));
  })' "$ROOT/../../packages/api-schema/src/widget.ts")
check "widgets: a verse a day brings yesterday's and tomorrow's words too, so it's right wherever it's seen" "$(echo "$w4" | j "(w => JSON.stringify(Object.keys(w).sort()) === '$NEAR' && Object.values(w).every(t => t.length > 20))(($SC).words)")" "$(echo "$w4" | cut -c1-500)"
app POST "/app/v1/items/$w4i" "$OT" '{"action":"reject"}' >/dev/null
check "widgets: Bible text typed where a reference belongs is refused" "$(call "$OA" save_widget '{"name":"x","blocks":[{"type":"verse","ref":"I am the vine"}]}' | j "j.result.isError === true")"
one() { call "$OA" save_widget "{\"name\":\"$1\",\"blocks\":[{\"type\":\"words\",\"text\":\"$1\"}]}"; }
# shown first, and added from the drawing in another color
sw=$(call "$OA" show_widget '{"name":"Abide","look":"sky","blocks":[{"type":"word","strongs":"g3306","ref":"John 15:4"},{"type":"plan"},{"type":"buttons","buttons":[{"does":"read"},{"does":"listen","ref":"Psalm 23"}]}]}'); SWD=$(echo "$sw" | j "($SC).draft_id || ''")
check "widgets: one that's only shown has our lexicon's word for it, and isn't in the app" "$(echo "$sw" | j "(s => s.status === 'draft' && s.id === '' && s.app_url === '' && s.widget.blocks[0].strongs === 'G3306' && /μένω/.test(s.widget.blocks[0].word) && s.widget.blocks[0].means && 'plans' in s.yours && s.widget.blocks[2].buttons[1].at.ref === 'Psalm 23')($SC)" | grep -q true && app GET /app/v1/pending "$OT" | j "!j.items.some(i => i.title === 'Abide')")" "$(echo "$sw" | cut -c1-600)"
sa=$(call "$OA" save_widget "{\"draft_id\":\"$SWD\",\"look\":\"rose\"}"); SAI=$(echo "$sa" | j "($SC).id || ''")
check "widgets: adding it takes its draft and the color they picked, waits for a yes, and adding it twice is adding it once" "$(echo "$sa" | j "(s => s.status === 'pending_approval' && s.widget.look === 'rose' && s.widget.blocks.length === 3)($SC)" | grep -q true && [ -n "$SAI" ] && [ "$(call "$OA" save_widget "{\"draft_id\":\"$SWD\"}" | j "($SC).id")" = "$SAI" ] && echo true)" "$(echo "$sa" | cut -c1-500)"
check "widgets: a draft that was never made is refused, and so is a word nobody wrote" "$(call "$OA" save_widget '{"draft_id":"drf_none"}' | j "j.result.isError === true && ($TEXT).includes('show_widget')" | grep -q true && call "$OA" show_widget '{"name":"x","blocks":[{"type":"word","strongs":"G99999"}]}' | j "j.result.isError === true")"
app POST "/app/v1/items/$SAI" "$OT" '{"action":"reject"}' >/dev/null
wa=$(one Older | j "($SC).id"); wb=$(one Newer | j "($SC).id"); app POST "/app/v1/items/$wb" "$OT" '{"action":"approve"}' >/dev/null
wl=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT")
check "log: a save says it's waiting until it's answered, whichever of them you answer first" "$(echo "$wl" | j "(([newer, older]) => newer.status === 'answered' && older.status === 'pending_approval' && j.waiting.length === 1 && j.waiting[0] === older.seq)(j.activity.filter(e => e.tool === 'save_widget' && (e.status === 'answered' || e.status === 'pending_approval')).sort((a, b) => b.seq - a.seq))")" "$(echo "$wl" | j "JSON.stringify([j.waiting, j.activity.slice(0, 6)])")"
app POST "/app/v1/items/$wa" "$OT" '{"action":"reject"}' >/dev/null
WREV=$(echo "$wl" | j 'j.rev'); wx=$(appc POST /app/v1/study "$OT" "{\"records\":[{\"type\":\"widget\",\"id\":\"${wb#wgt_}\",\"updated_at\":4766000000001,\"data\":null,\"deleted\":true}]}")
check "widgets: one deleted on a device is gone here too, and any other phone is told" "$([ "$wx" = 200 ] && app GET "/app/v1/feed?after=0&changes_after=$WREV&wait=0" "$OT" | j "j.changes.some(c => c.type === 'widget' && c.id === '${wb#wgt_}' && c.gone === true)")" "$wx"
check "widgets: what's in one you made is never taken" "$([ "$(appc POST /app/v1/study "$OT" '{"records":[{"type":"widget","id":"mine1","updated_at":4766000000001,"data":{"name":"Mine","look":"sage","blocks":[{"type":"words","text":"private"}]}}]}')" = 400 ] && echo true)"
wm=""; wn=""; for n in $(seq 30); do wn=$(one "Many $n"); id=$(echo "$wn" | j "($SC || {}).id || ''" 2>/dev/null); [ -n "$id" ] || break; wm="$wm $id"; done
wv=$(call "$OA" save_widget "{\"name\":\"Morning 3\",\"blocks\":[{\"type\":\"verse\",\"ref\":\"John 15:9\"}],\"replaces\":\"$WID\"}" | j "($SC).id || ''")
check "widgets: agents stop at 24, and can still make a new version of one" "$(echo "$wn" | j "j.result.isError === true && ($TEXT).includes('24 widgets')" | grep -q true && [ -n "$wv" ] && [ "$(echo $wm | wc -w | tr -d ' ')" = 23 ] && echo true)" "$(echo $wm | wc -w) $(echo "$wn" | cut -c1-300)"
for id in $wm $wv; do app POST "/app/v1/items/$id" "$OT" '{"action":"reject"}' >/dev/null; done

# -- a second phone, let in by the first
l2=$(app POST /app/v1/link/start "" '{"device_id":"smoke-owner-ipad","device_label":"Owner iPad"}'); L2C=$(echo "$l2" | j 'j.code'); L2P=$(echo "$l2" | j 'j.poll_token')
la=$(app POST /app/v1/link/approve "$OT" "{\"code\":\"$L2C\"}")
OT2=$(app POST /app/v1/link/poll "" "{\"code\":\"$L2C\",\"poll_token\":\"$L2P\"}" | j 'j.device_token || ""')
check "devices: the owner's phone lets in a second one, which owns the account too" "$(echo "$la" | j "j.device_label === 'Owner iPad'" | grep -q true && app GET /app/v1/status "$OT2" | j "j.owner === true && j.device_label === 'Owner iPad' && j.other_phones === 1")" "$la"

# -- a computer, given the study key by the phone that lets it in, and the study kept in step between them
PUBK=$(printf 'k%.0s' $(seq 43)); SEAL=$(printf 's%.0s' $(seq 163)); KID=smokekey12345678
mac() { app POST /app/v1/link/start "" "{\"device_id\":\"smoke-owner-mac\",\"device_label\":\"Owner Mac\",\"kind\":\"terminal\",\"public_key\":\"$PUBK\"}"; }
l3=$(mac); if echo "$l3" | grep -q rate_limited; then sleep 61; l3=$(mac); fi  # this script alone may ask for more codes than a minute allows
L3C=$(echo "$l3" | j 'j.code'); L3P=$(echo "$l3" | j 'j.poll_token')
lk=$(app GET "/app/v1/link?code=$L3C" "$OT")
check "devices: the phone sees what's asking before it says yes; a stranger doesn't" "$(echo "$lk" | j "j.device_label === 'Owner Mac' && j.kind === 'terminal' && j.public_key === '$PUBK'" | grep -q true && [ "$(appc GET "/app/v1/link?code=$L3C" "")" = 401 ] && [ "$(appc GET "/app/v1/link?code=AAAA-AAAA" "$OT")" = 404 ] && echo true)" "$lk"
app POST /app/v1/link/approve "$OT" "{\"code\":\"$L3C\",\"sealed_key\":\"$SEAL\"}" >/dev/null
lp3=$(app POST /app/v1/link/poll "" "{\"code\":\"$L3C\",\"poll_token\":\"$L3P\"}"); OT3=$(echo "$lp3" | j 'j.device_token || ""')
check "devices: the study key reaches the computer, still sealed" "$(echo "$lp3" | j "j.status === 'approved' && j.sealed_key === '$SEAL'")" "$lp3"
s0=$(appc POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":0,\"records\":[]}")
s1=$(app POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":0,\"start\":true,\"records\":[{\"k\":\"note/01SMOKE\",\"at\":1766000000001,\"box\":\"bG9ja2Vk\"}]}")
s2=$(app POST /app/v1/sync "$OT3" "{\"key_id\":\"$KID\",\"after\":0,\"records\":[]}")
check "sync: off until a device starts it, then what one sends the other gets" "$([ "$s0" = 403 ] && echo "$s1" | j "j.records.length === 0 && j.rev >= 1 && !!j.epoch" | grep -q true && echo "$s2" | j "j.records.length === 1 && j.records[0].box === 'bG9ja2Vk' && j.records[0].k === 'note/01SMOKE'" | grep -q true && echo true)" "$s0 $s1 $s2"
s3=$(app POST /app/v1/sync "$OT3" "{\"key_id\":\"$KID\",\"after\":1,\"records\":[{\"k\":\"note/01SMOKE\",\"at\":1766000000000,\"box\":\"b2xkZXI\"}]}"); s4=$(app POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":1,\"records\":[]}")
s5=$(appc POST /app/v1/sync "$OT3" "{\"key_id\":\"anotherkey123456\",\"after\":0,\"records\":[]}")
check "sync: an older change never replaces a newer one, and another key is refused" "$(echo "$s4" | j "j.records.length === 0" | grep -q true && [ "$s5" = 403 ] && echo true)" "$s3 $s4"
ff=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT3"); fo=$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT")
check "sync: the feed tells the other device there's something new, not the one that sent it" "$(echo "$ff" | j "j.sync >= 1" | grep -q true && echo "$fo" | j "j.sync === 0" | grep -q true && echo true)" "$(echo "$ff" | j j.sync) $(echo "$fo" | j j.sync)"
sa=$(mcp "$OA" '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_notes","arguments":{"query":"bG9ja2Vk"}}}')
check "sync: agents can't see any of it" "$(echo "$sa" | grep -q 'bG9ja2Vk\|01SMOKE' || echo true)" "$sa"
dv=$(app GET /app/v1/devices "$OT"); dr=$(appc DELETE /app/v1/devices/smoke-owner-mac "$OT")
check "devices: they're listed, and one can be signed out from another" "$(echo "$dv" | j "j.devices.length === 3 && j.devices[0].this_one === true && j.devices[2].kind === 'terminal' && j.devices[2].label === 'Owner Mac'" | grep -q true && [ "$dr" = 200 ] && [ "$(appc GET /app/v1/status "$OT3")" = 401 ] && echo true)" "$dv $dr"
sc=$(appc DELETE /app/v1/sync "$OT"); st=$(app GET /app/v1/status "$OT")
s6=$(appc POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":0,\"records\":[]}")
check "sync: turning it off erases the copy" "$([ "$sc" = 200 ] && echo "$st" | j "j.sync === false" | grep -q true && [ "$s6" = 403 ] && echo true)" "$sc $st"
s7=$(app POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":0,\"start\":true,\"by_itself\":true,\"records\":[]}"); s8=$(appc POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":0,\"start\":true,\"records\":[]}")
s9=$(appc DELETE "/app/v1/sync?again=1" "$OT"); s10=$(appc POST /app/v1/sync "$OT" "{\"key_id\":\"$KID\",\"after\":0,\"start\":true,\"by_itself\":true,\"records\":[]}"); appc DELETE /app/v1/sync "$OT" >/dev/null
check "sync: once it's off it doesn't start by itself, unless it was only erased to start again" "$(echo "$s7" | j "j.error === 'sync_off'" | grep -q true && [ "$s8$s9$s10" = 200200200 ] && echo true)" "$s7 $s8 $s9 $s10"

# -- the end of an agent, and of the account
# -- the agents on one of your own computers
mk=$(app POST /app/v1/agents "$OT" '{"name":"Agents on this Mac"}'); MKT=$(echo "$mk" | j 'j.token || ""'); MKA=$(echo "$mk" | j 'j.agent ? j.agent.id : ""')
lq=$(call "$MKT" list_questions '{}')
check "agents: a computer lets in its own, with a key that works on /mcp" "$(echo "$mk" | j "/^bcli_pat_/.test(j.token) && j.agent.kind === 'token' && j.agent.name === 'Agents on this Mac' && j.agent.mode === 'full'" | grep -q true && echo "$lq" | j "Array.isArray(($SC).questions)")" "$mk $(echo "$lq" | head -c 300)"
check "agents: without a name → 400, and not without a device token" "$([ "$(appc POST /app/v1/agents "$OT" '{}')" = 400 ] && [ "$(appc POST /app/v1/agents "$MKT" '{"name":"x"}')" = 401 ] && echo true)"
mkd=$(appc DELETE "/app/v1/agents/$MKA" "$OT"); mkc=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/mcp" -H "Authorization: Bearer $MKT" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')
check "agents: disconnecting ends that key too" "$([ "$mkd" = 200 ] && [ "$mkc" = 401 ] && echo true)" "$mkd $mkc"

dc=$(appc DELETE "/app/v1/agents/$AGT" "$OT")
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/mcp" -H "Authorization: Bearer $OA" -H 'Content-Type: application/json' -d "$INIT")
rr=$(curl -s -X POST "$BASE/token" -d grant_type=refresh_token --data-urlencode "refresh_token=$ORT" --data-urlencode "client_id=$CLIENT_ID")
check "agents: disconnecting ends its access token and its refresh token" "$([ "$dc" = 200 ] && [ "$code" = 401 ] && echo "$rr" | j "!!j.error" | grep -q true && app GET /app/v1/agents "$OT" | j "j.agents.length === 0")" "$dc $code $rr"
cw=$(appc PUT /app/v1/consent "$OT2" '{"granted":false,"text_version":"smoke","at":2}')
check "consent: withdrawing it closes study data again" "$([ "$cw" = 200 ] && [ "$(appc POST /app/v1/study "$OT" "$hl")" = 403 ] && echo true)" "$cw"
check "consent: withdrawing it never tells another phone your own question was deleted" "$(app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$OT" | j "!j.changes.some(c => c.id === 'q1')")"
td=$(appc POST /app/v1/study "$OT" '{"records":[{"type":"note","id":"n1","updated_at":1766000000009,"data":null,"deleted":true}]}')
mx=$(appc POST /app/v1/study "$OT" "${hl%]\}},{\"type\":\"note\",\"id\":\"n1\",\"updated_at\":1766000000009,\"data\":null}]}")
check "consent: taking something down never needs it, and nothing else gets in alongside" "$([ "$td" = 200 ] && [ "$mx" = 403 ] && echo true)" "$td $mx"
da=$(appc DELETE /app/v1/account "$OT")
check "account: deleting it signs out every phone" "$([ "$da" = 200 ] && [ "$(appc GET /app/v1/status "$OT")" = 401 ] && [ "$(appc GET /app/v1/status "$OT2")" = 401 ] && echo true)" "$da"
check "routes: an unknown path → 404, a wrong method → 405" "$([ "$(appc GET /app/v1/nothing "")" = 404 ] && [ "$(appc PUT /app/v1/feed "")" = 405 ] && echo true)"

# ------------------------------------------------------------ study reports
dev POST /dev/consent '{"granted":true}' >/dev/null
RP=$(dev POST /dev/tokens '{"name":"Smoke reports","mode":"full"}' | j 'j.token'); RX=$(dev POST /dev/tokens '{"name":"Smoke other","mode":"full"}' | j 'j.token')
RN="abide$RANDOM$RANDOM"  # a title of its own, so an earlier run doesn't get in the way
KN="keep$RANDOM$RANDOM"   # and one for the report that keeps itself
REPORT='{"title":"To '"$RN"' is to stay","summary":"One verb, again and again.","sources":["Interlinear"],"blocks":[{"type":"scripture","ref":"John 15:4","mark":["remain"]},{"type":"word","strongs":"G3306"},{"type":"thread","items":[{"ref":"John 15:1","text":"The true vine"},{"ref":"Psalm 80:8","text":"A vine out of Egypt"}]},{"type":"questions","items":[{"text":"Where do I stay?"}]}]}'
rt=$(mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
check "reports: show_report and open_report carry the view, save_report doesn't" "$(echo "$rt" | j "(n => n('show_report')._meta.ui.resourceUri === 'ui://bible-cli/report' && n('open_report')._meta.ui.resourceUri === 'ui://bible-cli/report' && !n('save_report')._meta && n('show_report').annotations.readOnlyHint === false && n('save_report').annotations.readOnlyHint === false)(x => j.result.tools.find(t => t.name === x))")"
rl=$(mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"resources/list"}'); rv=$(mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"ui://bible-cli/report"}}')
check "reports: the view is listed and served as an MCP app" "$([ "$(echo "$rl" | j "j.result.resources.some(r => r.uri === 'ui://bible-cli/report' && r.mimeType === 'text/html;profile=mcp-app')")" = true ] && echo "$rv" | j "(c => c.mimeType === 'text/html;profile=mcp-app' && c.text.startsWith('<!doctype html>') && c.text.includes('$BASE/fonts/') && !c.text.includes('__ORIGIN__') && JSON.stringify(c._meta.ui.csp.resourceDomains) === '[\"$BASE\",\"https://audio.biblecli.org\"]' && c._meta.ui.csp.connectDomains.length === 0)(j.result.contents[0])")"
check "reports: any other resource → not found" "$(mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"ui://bible-cli/nope"}}' | j 'j.error.code === -32002')"
check "reports: its typefaces load from a sandboxed page" "$(curl -s -o /dev/null -D - "$BASE/fonts/literata.woff2" | tr -d '\r' | grep -qi '^access-control-allow-origin: \*$' && echo true)"
kp=$(call "$RP" show_report "$(echo "$REPORT" | sed "s/$RN/$KN/")"); KP=$(echo "$kp" | j "($SC).id || ''")
check "reports: showing one keeps it, unless that's turned off" "$(echo "$kp" | j "($SC).status === 'saved' && ($SC).draft_id === null && ($SC).by === 'Smoke reports' && ($TEXT).includes('replaces \"$KP\"')" | grep -q true && call "$RP" search_research "{\"query\":\"$KN\"}" | j "($SC).count === 1 && ($SC).research[0].id === '$KP'")" "$(echo "$kp" | cut -c1-300)"
dev POST /dev/settings '{"keep_reports":false}' >/dev/null
sh1=$(call "$RP" show_report "$REPORT"); DR=$(echo "$sh1" | j "($SC).draft_id || ''")
check "reports: show_report fills in the verse and the word" "$(echo "$sh1" | j "(s => s.status === 'draft' && s.id === null && s.passages['43015004-43015004-BSB'].verses[0].text.includes('emain') && s.report.blocks[1].word.lemma === 'μ\\u03ADνω' && s.report.blocks[1].word.total > 100 && s.report.blocks[1].word.books[42] > 30 && s.report.refs.includes('John 15:4'))($SC) && ($TEXT).includes('> ') && ($TEXT).includes('$DR')")" "$(echo "$sh1" | cut -c1-300)"
check "reports: with that off, showing one saves nothing" "$(call "$RP" search_research "{\"query\":\"$RN\"}" | j "($SC).count === 0")"
bad=$(call "$RP" show_report '{"title":"x","blocks":[{"type":"word","strongs":"G9999"}],"refs":["John 1:1"]}')
check "reports: a number with no word behind it is refused with a way forward" "$(echo "$bad" | j "j.result.isError === true && ($TEXT).includes('G9999')")" "$bad"
sv=$(call "$RP" save_report "{\"draft_id\":\"$DR\"}"); RID=$(echo "$sv" | j "($SC).id || ''")
sv2=$(call "$RP" save_report "{\"draft_id\":\"$DR\"}")
check "reports: save_report keeps it, once" "$([ -n "$RID" ] && echo "$sv" | j "($SC).status === 'saved' && ($SC).app_url.endsWith('/app/research/$RID')" | grep -q true && [ "$(echo "$sv2" | j "($SC).id")" = "$RID" ] && echo true)" "$sv"
op=$(call "$RP" open_report "{\"id\":\"$RID\"}")
check "reports: open_report gives back the same report, with its verses" "$(echo "$op" | j "(s => s.status === 'saved' && s.id === '$RID' && s.by === 'Smoke reports' && s.draft_id === null && s.report.blocks.length === 4 && s.report.sources[0] === 'Interlinear' && !!s.passages['43015004-43015004-BSB'])($SC)")" "$(echo "$op" | cut -c1-300)"
check "reports: get_research reads it as text" "$(call "$RP" get_research "{\"id\":\"$RID\"}" | j "(i => i.report === true && !i.blocks && i.body_md.includes('G3306'))(($SC).item)")"
n2=$(call "$RP" show_report "$(echo "$REPORT" | sed "s/\"sources\"/\"replaces\":\"$RID\",\"sources\"/")"); RID2=$(call "$RP" save_report "{\"draft_id\":\"$(echo "$n2" | j "($SC).draft_id")\"}" | j "($SC).id || ''")
check "reports: a new version takes the old one's place in a search, and the old one is kept" "$([ -n "$RID2" ] && [ "$RID2" != "$RID" ] && call "$RP" search_research "{\"query\":\"$RN\"}" | j "($SC).count === 1 && ($SC).research[0].id === '$RID2'" | grep -q true && [ "$(call "$RP" open_report "{\"id\":\"$RID\"}" | j "($SC).status")" = saved ] && echo true)"
ds=$(call "$RX" save_report "{\"draft_id\":\"$DR\"}")
check "reports: one agent can't save another's draft" "$(echo "$ds" | j "j.result.isError === true && ($TEXT).includes('show_report')")" "$ds"
as=$(call "$AP" show_report "$REPORT"); ap2=$(call "$AP" save_report "{\"draft_id\":\"$(echo "$as" | j "($SC).draft_id")\"}")
check "reports: an approval agent's report waits for the user" "$(echo "$ap2" | j "($SC).status === 'pending_approval'")" "$ap2"
rs=$(call "$RO" show_report "$REPORT")
check "reports: a read-only agent can show one but has nothing to save with" "$([ "$(echo "$rs" | j "($SC).status === 'draft' && ($SC).draft_id === null")" = true ] && call "$RO" save_report "{\"draft_id\":\"$DR\"}" | j 'j.result.isError === true')" "$(echo "$rs" | cut -c1-200)"
# pages of the app in the chat
check "pages: open_page carries its view, and only a page can call turn_page" "$(echo "$rt" | j "(n => n('open_page')._meta.ui.resourceUri === 'ui://bible-cli/page' && n('save_note')._meta.ui.resourceUri === 'ui://bible-cli/page' && JSON.stringify(n('turn_page')._meta.ui) === '{\"visibility\":[\"app\"]}')(x => j.result.tools.find(t => t.name === x))")"
check "pages: the view is listed and served, and may copy" "$([ "$(echo "$rl" | j "j.result.resources.some(r => r.uri === 'ui://bible-cli/page')")" = true ] && mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"ui://bible-cli/page"}}' | j "(c => c.uri === 'ui://bible-cli/page' && c.text.startsWith('<!doctype html>') && !c.text.includes('__ORIGIN__') && !!c._meta.ui.permissions.clipboardWrite)(j.result.contents[0])")"
pg=$(call "$RP" open_page '{"ref":"John 15:4-5","translation":"KJV"}')
check "pages: a chapter comes laid out, with the verses that were asked for" "$(echo "$pg" | j "(p => p.kind === 'bible' && p.book === 43 && p.chapter === 15 && p.translation === 'KJV' && JSON.stringify(p.verses) === '[4,5]' && JSON.stringify(p.parts).includes('Abide in me') && Array.isArray(p.highlights))(($SC).page)")" "$(echo "$pg" | cut -c1-300)"
vs=$(call "$RP" turn_page '{"page":"verse","ref":"John 15:4"}')
check "pages: a verse up close has its words, other places and translations" "$(echo "$vs" | j "(p => p.kind === 'verse' && p.words.some(w => w.strongs === 'G3306') && p.connections.length > 0 && p.connections[0].text.length > 0 && p.versions.length > 3)(($SC).page)")" "$(echo "$vs" | cut -c1-300)"
check "pages: a word says how often it's used, and where" "$(call "$RP" turn_page '{"page":"word","strongs":"G3306"}' | j "(p => p.kind === 'word' && p.word.total > 100 && p.word.books[42] > 30)(($SC).page)")"
# cards in an answer
check "cards: the tools that show carry their view, and the ones that read say so" "$(echo "$rt" | j "(n => ['show_verse', 'show_connections', 'show_word'].every(x => n(x)._meta.ui.resourceUri === 'ui://bible-cli/card' && n(x).annotations.readOnlyHint) && n('passage').description.includes('show_verse') && !n('outline').description.includes('show_verse'))(x => j.result.tools.find(t => t.name === x))")"
check "cards: the view is listed and served" "$([ "$(echo "$rl" | j "j.result.resources.some(r => r.uri === 'ui://bible-cli/card')")" = true ] && mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"ui://bible-cli/card"}}' | j "(c => c.uri === 'ui://bible-cli/card' && c.text.startsWith('<!doctype html>'))(j.result.contents[0])")"
cd1=$(call "$RP" show_verse '{"refs":["Isaiah 53:5","1 Peter 2:24"],"translation":"KJV","open":"compare"}')
check "cards: a verse comes with nothing around it, and in other translations when that's asked for" "$(echo "$cd1" | j "(p => p.kind === 'card' && p.passages.length === 2 && p.passages.every(x => x.translation === 'KJV' && x.chapters[0].parts.every(y => Array.isArray(y))) && p.close.versions.length > 3 && ($TEXT).includes('stripes'))(($SC).page)")" "$(echo "$cd1" | cut -c1-300)"
cd0=$(call "$RP" show_verse '{"refs":["John 15:4"],"translation":"WEB"}')
check "cards: a passage can be listened to when somebody reads that translation" "$([ "$(echo "$cd1" | j "(p => p.passages.every(x => (s => s.url.startsWith('https://audio.biblecli.org/david/KJV_') && s.at.length === 1 && s.end > s.at[0][1])(x.chapters[0].sound)))(($SC).page)")" = true ] && echo "$cd0" | j "($SC).page.passages[0].chapters[0].sound === undefined")"
cd2=$(call "$RP" show_connections '{"ref":"John 15:1","to":[{"ref":"Psalm 80:8","why":"the vine from Egypt"}]}'); cd3=$(call "$RP" show_connections '{"ref":"John 15:4"}')
check "cards: a verse leads to the passages an agent chose, or to the strongest ones" "$([ "$(echo "$cd2" | j "(c => c.chosen && c.connections.length === 1 && c.connections[0].start === 19080008 && /vine/.test(c.connections[0].text))(($SC).page.close)")" = true ] && echo "$cd3" | j "(c => !c.chosen && c.connections.length > 4 && c.connections.every(x => x.start > 1e6))(($SC).page.close)")" "$(echo "$cd2" | cut -c1-300)"
cd4=$(call "$RP" show_word '{"strongs":"G3306","ref":"John 15:4"}')
check "cards: a word comes with its verses, the one in question first" "$(echo "$cd4" | j "(u => u.book === 43 && u.verses[0].start === 43015004 && u.verses[0].here && u.verses.length > 20 && u.verses.every(v => v.text && v.forms.length))(($SC).page.uses) && ($SC).app_url.endsWith('/read/bsb/john/15/4?look=interlinear&word=G3306')")" "$(echo "$cd4" | cut -c1-300)"
check "cards: more than one holds is refused, with somewhere else to go" "$(call "$RP" show_verse '{"refs":["Psalm 119"]}' | j "j.result.isError === true && ($TEXT).includes('open_page')")"
# something to do in the chat
check "practice: it carries a view of its own, and that's served" "$([ "$(echo "$rt" | j "(t => t._meta.ui.resourceUri === 'ui://bible-cli/practice' && t.annotations.readOnlyHint)(j.result.tools.find(t => t.name === 'practice'))")" = true ] && mcp "$RP" '{"jsonrpc":"2.0","id":2,"method":"resources/read","params":{"uri":"ui://bible-cli/practice"}}' | j "(c => c.uri === 'ui://bible-cli/practice' && c.text.startsWith('<!doctype html>'))(j.result.contents[0])")"
pq=$(call "$RP" practice '{"title":"John 15","questions":[{"text":"Who is the vine?","options":["Israel","Jesus"],"right":"Jesus","explain":"He says so twice.","ref":"John 15:5"},{"text":"What does it mean to remain?"}]}')
check "practice: a quiz has the passage behind each answer, and the words for the agent don't have the answer" "$(echo "$pq" | j "(p => p.kind === 'quiz' && p.questions.length === 2 && p.passages['John 15:5'].verses[0].text.includes('vine'))(($SC).page) && ($TEXT).includes('Who is the vine?') && !($TEXT).includes('He says so twice')")" "$(echo "$pq" | cut -c1-300)"
ev=$(call "$RP" show_everywhere '{"words":"living water"}'); en=$(call "$RP" show_everywhere '{"words":"verily, verily","translation":"BSB"}'); el=$(call "$RP" show_everywhere '{"words":"God","translation":"KJV","ref":"John"}')
check "cards: everywhere the Bible says something, with the verses" "$(echo "$ev" | j "(p => p.kind === 'everywhere' && p.total === 7 && p.books[42] === 3 && p.uses.book === 43 && p.uses.verses.every(v => v.text.toLowerCase().includes('living water')))(($SC).page) && ($SC).app_url.endsWith('/app/search/living-water')")" "$(echo "$ev" | cut -c1-300)"
check "cards: it says when that's nowhere, and counts every book of what's in thousands of verses" "$([ "$(echo "$en" | j "(p => p.total === 0 && p.uses === null && p.elsewhere.some(t => t.translation === 'KJV' && t.total === 25))(($SC).page)")" = true ] && echo "$el" | j "(p => p.total > 3500 && p.uses.book === 43 && p.books.reduce((a, b) => a + b, 0) === p.total)(($SC).page)")" "$(echo "$en" | cut -c1-300) $(echo "$el" | cut -c1-300)"
nm=$(call "$RP" show_person_or_place '{"name":"Mary","ref":"Luke 10:39"}'); np=$(call "$RP" show_person_or_place '{"name":"Bethlehem"}'); nn=$(call "$RP" show_person_or_place '{"name":"Bethlehm"}')
check "cards: the one of a name that the passage means, with her family and the others called that" "$(echo "$nm" | j "(p => p.kind === 'named' && p.line === 'Sister of Martha' && p.facts.family[0].who.length === 2 && p.uses.verses[0].here && p.uses.verses[0].forms.includes('Mary') && p.others.length > 3)(($SC).page)")" "$(echo "$nm" | cut -c1-300)"
check "cards: a place has its map beside the page, where the agent's words don't have it" "$(echo "$np" | j "(p => p.facts.sure === 3 && p.facts.way.includes('south of Jerusalem'))(($SC).page) && j.result._meta['org.biblecli/map'].levels.length === 3 && ($TEXT).includes('We know where it was') && ($TEXT).length < 6000")" "$(echo "$np" | cut -c1-300)"
check "cards: a name spelled wrong finds nobody, and says who it may have been" "$(echo "$nn" | j "j.result.isError === true && ($TEXT).includes('Bethlehem')")" "$(echo "$nn" | cut -c1-300)"
# pictures of time, family and echoes, which the app has too
check "pictures: a person comes with their family tree beside the page, and the years they lived in" "$(call "$RP" show_person_or_place '{"name":"David"}' | j "(f => f.tree.up[0].main.p.name === 'Jesse' && f.line.includes(f.tree.me.id) && !JSON.stringify(j.result.structuredContent).includes('\"homes\"'))(j.result._meta['org.biblecli/family']) && /BC\$/.test(($SC).page.facts.when)")"
tw=$(call "$RP" show_timeline '{"name":"Isaiah"}'); tx=$(call "$RP" show_timeline '{"ref":"Exodus 14"}'); tj=$(call "$RP" show_timeline '{"ref":"Job 3"}')
check "pictures: who was king when Isaiah spoke, with where the years were read" "$(echo "$tw" | j "(p => p.kind === 'time' && p.years.chart === 'kings' && p.source.includes('Tyndale'))(($SC).page) && ['Uzziah', 'Jotham', 'Ahaz', 'Hezekiah'].every(k => ($TEXT).includes(k))")" "$(echo "$tw" | cut -c1-300)"
check "pictures: the Exodus has both its dates, and nobody makes one up for Job" "$([ "$(echo "$tx" | j "($TEXT).includes('If the Exodus was early') && ($TEXT).includes('If it was late')")" = true ] && echo "$tj" | j "j.result.isError === true && ($TEXT).includes('Nobody can say when')")" "$(echo "$tx" | cut -c1-300) $(echo "$tj" | cut -c1-300)"
jw=$(call "$RP" show_journey '{"ref":"Acts 16"}'); je=$(call "$RP" show_journey '{"journey":"exodus","stop":"Mount Sinai"}')
check "pictures: a chapter finds the journey it's on, with the line beside the page" "$(echo "$jw" | j "(p => p.kind === 'journey' && p.id === 'paul-2' && p.stops[6].name === 'Philippi' && p.stops[6].text.includes('Philippi'))(($SC).page) && j.result._meta['org.biblecli/map'].levels[0].routes[0].legs.length > 3 && ($TEXT).includes('stops 2 to 7 of 18') && ($TEXT).length < 6000")" "$(echo "$jw" | cut -c1-300)"
check "pictures: and the way out of Egypt says nobody can draw it for certain" "$(echo "$je" | j "(p => p.at === 9 && p.stops[9].unsure === true)(($SC).page) && ($TEXT).includes('Nobody can draw this way for certain')")" "$(echo "$je" | cut -c1-300)"
fi=$(call "$RP" show_find '{"ref":"2 Kings 20"}'); fn=$(call "$RP" show_find '{"name":"pilate stone"}')
check "pictures: what was dug up about a passage, with the verse it's in and who took the photo" "$(echo "$fi" | j "(p => p.kind === 'find' && p.id === 'siloam-tunnel' && p.verses[0].ref === '2 Kings 20:20' && p.verses[0].verses[0].text.includes('tunnel') && p.also.some(f => f.id === 'siloam-inscription') && ($TEXT).includes(p.photo.by))(($SC).page)")" "$(echo "$fi" | cut -c1-300)"
FP=$(echo "$fn" | j "($SC).page.photo.src")
check "pictures: and the photo is here, for a page on another site to show" "$([ "$(curl -s -o /dev/null -D - "$FP" | tr -d '\r' | grep -ic -e '^content-type: image/webp' -e '^access-control-allow-origin: \*' -e '^cross-origin-resource-policy: cross-origin')" = 3 ] && echo true)" "$FP"
he=$(call "$RP" show_echoes '{"ref":"Psalm 22"}')
check "pictures: where else a psalm is heard, with the words both have" "$(echo "$he" | j "(p => p.kind === 'echoes' && p.verses[0].start === 19022001 && p.verses[0].heard.some(h => h.ref === 'Mark 15:34' && h.words.some(w => w.both && w.s.includes('My God'))))(($SC).page) && ($SC).app_url.endsWith('/read/bsb/psalms/22')")" "$(echo "$he" | cut -c1-300)"
bs=$(call "$RP" show_side_by_side '{"title":"The baptism of Jesus","translation":"BSB","passages":["Matthew 3:13-17","Mark 1:9-11","Luke 3:21-22"],"parts":[{"title":"The heavens open","refs":["Matthew 3:16","Mark 1:10","Luke 3:21-22"]},{"title":"The voice","refs":["Matthew 3:17","Mark 1:11",""]}]}')
check "cards: one story in three Gospels, with what they share, and where one of them has what an agent left out" "$(echo "$bs" | j "(p => p.kind === 'beside' && p.parts.length === 2 && p.parts[1].at[2] === null && p.parts[1].at[1].ref === 'Mark 1:11')(($SC).page) && ($TEXT).includes('in all three: “My beloved Son') && ($TEXT).includes('some of the same words in Luke 3:22')")" "$(echo "$bs" | cut -c1-300)"
pv=$(call "$RP" practice '{"learn":"Psalm 23:1"}')
check "practice: a verse to learn comes without its psalm's title" "$(echo "$pv" | j "(p => p.kind === 'learn' && p.passage.ref === 'Psalm 23:1' && JSON.stringify(p.passage.chapters[0].parts).includes('shepherd') && !JSON.stringify(p.passage.chapters[0].parts).includes('David'))(($SC).page)")" "$(echo "$pv" | cut -c1-300)"
nt=$(call "$RP" save_note "{\"text\":\"Stay. $RN\",\"refs\":[\"John 15:4\"]}"); NT=$(echo "$nt" | j "($SC).id || ''")
check "pages: a note that was just saved is drawn, and is on its chapter after that" "$([ -n "$NT" ] && [ "$(echo "$nt" | j "($SC).page.kind === 'note' && ($SC).page.note.id === '$NT'")" = true ] && call "$RP" open_page '{"ref":"John 15"}' | j "($SC).page.notes.some(n => n.id === '$NT' && n.start === 43015004)")" "$nt"
# what's done on a page by hand is the user's, and something they kept is shown in their own words
PK=$(echo "$nt" | j "j.result._meta['org.biblecli/page-key'] || ''")
hand=$(call "$RP" save_note "{\"text\":\"Mine, typed here. $RN\",\"refs\":[\"John 15:4\"],\"page_key\":\"$PK\"}"); HAND=$(echo "$hand" | j "($SC).id || ''")
check "pages: a note typed on one is the user's own, and the key for that isn't in what an agent reads" "$([ -n "$PK" ] && [ "$(echo "$nt" | j "($SC).page.note.by !== null && !($TEXT).includes('$PK') && !JSON.stringify($SC).includes('$PK')")" = true ] && [ "$(echo "$hand" | j "($SC).page.note.by === null")" = true ] && call "$RP" get_note "{\"id\":\"$HAND\"}" | j "($SC).item.source.kind === 'user'")" "$hand"
kp=$(call "$RP" show_kept "{\"items\":[{\"id\":\"$HAND\",\"quote\":\"mine, typed here\"}]}"); kq=$(call "$RP" show_kept "{\"items\":[{\"id\":\"$HAND\",\"quote\":\"typed by somebody else\"}]}")
check "cards: a line of a note is shown the way the note has it, and nothing they didn't write is" "$([ "$(echo "$kq" | j "j.result.isError === true && ($TEXT).includes('word for word')")" = true ] && echo "$kp" | j "(t => t.of === 'note' && t.text === 'Mine, typed here.' && t.more && t.by === null)(($SC).page.things[0])")" "$kp $kq"
check "pages: opening one that isn't there says so" "$(call "$RP" open_page '{"page":"note","id":"nte_nothing"}' | j "($SC).page.kind === 'missing' || j.result.isError === true")"
dev POST /dev/consent '{"granted":false}' >/dev/null
check "reports: opening a saved one needs the user's consent; showing a new one doesn't" "$([ "$(call "$RP" open_report "{\"id\":\"$RID\"}" | j "($SC).status !== 'saved'")" = true ] && call "$RP" show_report "$REPORT" | j "($SC).status === 'draft'")"
check "pages: without consent the Bible still opens, with nothing of the user's on it, and their notes don't" "$([ "$(call "$RP" open_page '{"ref":"John 15"}' | j "(p => p.kind === 'bible' && p.parts.length > 0 && p.notes.length === 0 && p.highlights.length === 0)(($SC).page)")" = true ] && call "$RP" open_page '{"page":"notes"}' | j "($SC).page.kind === 'closed' && !JSON.stringify(j).includes('$RN')")"
for t in "$RP" "$RX"; do dev DELETE "/dev/tokens/${t: -4}" >/dev/null; done
dev POST /dev/settings '{"keep_reports":true}' >/dev/null

# ------------------------------------------------- finding, and laying out
BD="brain-$RANDOM$RANDOM"
BT=$(app POST /app/v1/account "" "{\"device_id\":\"$BD\",\"device_label\":\"Brain\"}" | j 'j.device_token || ""')
BA=$(app POST /app/v1/agents "$BT" '{"name":"Brain agent"}' | j 'j.token || ""')
check "find: nothing can be looked for before the user agrees" "$(call "$BA" search_my_study '{"query":"rest"}' | j "($SC).status === 'consent_needed'")"
appc PUT /app/v1/consent "$BT" '{"granted":true,"text_version":"v3-2026-12","at":1}' >/dev/null
bn() { printf '{"type":"note","id":"%s","updated_at":1766000000001,"data":{"title":null,"body_md":"%s","type":"%s","anchors":[%s],"created_at":1766000000000}}' "$1" "$2" "$3" "${4:-}"; }
bs=$(appc POST /app/v1/study "$BT" "{\"records\":[$(bn b1 'Pastor said to let it go even before he says sorry. Holding on only hurts me.' sermon '{"start":40018021,"end":40018022}'),$(bn b2 'Bought tomatoes, basil and two loaves for Saturday supper.' journal),$(bn b3 'The boat trip was cancelled because of the wind.' journal),$(bn b4 'grace is not earned first point it is given second point it is kept' sermon)]}")
# the wording before this one didn't say a model reads the server's copy, so it doesn't
fo=$(call "$BA" search_my_study '{"query":"forgiving someone who wronged you"}')
fw=$(call "$BA" search_my_study '{"query":"pastor"}')
check "find: whoever agreed to the older wording is only searched by words" "$(echo "$fo" | j "($SC).count === 0 && ($SC).note.includes('words only')" | grep -q true && echo "$fw" | j "($SC).results[0].id === 'b1' && ($SC).results[0].matched === 'words'")" "$fo $fw"
appc PUT /app/v1/consent "$BT" "{\"granted\":true,\"text_version\":\"$(sed -n "s/^export const CONSENT_TEXT_VERSION = '\(.*\)';/\1/p" "$(dirname "$0")/../../../packages/study/src/consent.ts")\",\"at\":2}" >/dev/null
fd=$(call "$BA" search_my_study '{"query":"forgiving someone who wronged you"}')
check "find: a note is found by what it means, with none of its words in the question" "$([ "$bs" = 200 ] && echo "$fd" | j "($SC).results[0].id === 'b1' && ($SC).results[0].matched === 'meaning' && ($SC).results[0].refs[0] === 'Matthew 18:21–22' && !($SC).note")" "$bs $(echo "$fd" | cut -c1-700)"
check "find: what has nothing to do with it is left out" "$(echo "$fd" | j "!($SC).results.some(r => r.id === 'b3' || r.id === 'b2')")" "$(echo "$fd" | j "($SC).results.map(r => r.id + ' ' + r.matched)")"
check "find: by a word in another form, and only about a passage" "$(call "$BA" search_my_study '{"query":"cancelling"}' | j "($SC).results[0].id === 'b3'" | grep -q true && call "$BA" search_my_study '{"query":"pastor","ref":"Matthew 18"}' | j "($SC).count === 1")"
lb=$(call "$BA" format_note '{"id":"b4","title":"Grace","body_md":"## Grace is not earned\n\n1. First point: **it is given**\n2. Second point: **it is kept**"}')
check "layout: a note can be laid out, and reaches the phone" "$(echo "$lb" | j "($SC).status === 'saved' && ($SC).id === 'b4'" | grep -q true && app GET "/app/v1/feed?after=0&changes_after=0&wait=0" "$BT" | j "(l => l.note_id === 'b4' && l.title === 'Grace' && l.source.display_name === 'Brain agent')(j.changes.find(c => c.type === 'layout').layout)")" "$lb"
lw=$(call "$BA" format_note '{"id":"b1","body_md":"Forgive."}')
check "layout: the words can't go missing" "$(echo "$lw" | j "j.result.isError === true && ($TEXT).includes('leaves out')")" "$lw"
appc POST /app/v1/study "$BT" '{"records":[{"type":"note","id":"b1","updated_at":1766000000009,"data":null}]}' >/dev/null
check "find: a hidden note is gone at once" "$(call "$BA" search_my_study '{"query":"forgiving someone who wronged you"}' | j "!($SC).results.some(r => r.id === 'b1')")"
check "settings: keeping every report is on, and can be turned off" "$(app GET /app/v1/status "$BT" | j 'j.keep_reports === true' | grep -q true && [ "$(appc PUT /app/v1/settings "$BT" '{"keep_reports":false}')" = 200 ] && app GET /app/v1/status "$BT" | j 'j.keep_reports === false')"
check "settings: anything else is refused" "$([ "$(appc PUT /app/v1/settings "$BT" '{"keep_reports":"no"}')" = 400 ] && echo true)"
appc DELETE /app/v1/account "$BT" >/dev/null

# ------------------------------------------------------- links people share
nd() { printf '{"device_id":"shared-%s","device_label":"Shared"}' "$RANDOM$RANDOM"; }
S1=$(app POST /app/v1/account "" "$(nd)" | j 'j.device_token || ""'); S2=$(app POST /app/v1/account "" "$(nd)" | j 'j.device_token || ""')
SL=$(app POST /app/v1/shared-links "$S1" '{"box":"locked-one","label":"label-one"}' | j 'j.id || ""')
check "shared links: one can be made" "$([ ${#SL} = 22 ] && echo true)" "$SL"
curl -s -D "$TMP/hs" "$BASE/shared-links/$SL" > "$TMP/s"
check "shared links: anyone with it gets the locked copy, from any website, and it's never kept or listed" "$(j "j.box === 'locked-one' && j.at > 0 && Object.keys(j).length === 2" < "$TMP/s" | grep -q true && grep -qi '^access-control-allow-origin: \*' "$TMP/hs" && grep -qi '^cache-control: no-store' "$TMP/hs" && grep -qi '^x-robots-tag: noindex' "$TMP/hs" && echo true)" "$(cat "$TMP/s")"
check "shared links: a new copy goes under the same link" "$([ "$(appc PUT "/app/v1/shared-links/$SL" "$S1" '{"box":"locked-two"}')" = 200 ] && curl -s "$BASE/shared-links/$SL" | j "j.box === 'locked-two'")"
check "shared links: they're listed for whoever made them, and nobody else" "$(app GET /app/v1/shared-links "$S1" | j "j.links.length === 1 && j.links[0].id === '$SL' && j.links[0].label === 'label-one' && !('box' in j.links[0])" | grep -q true && app GET /app/v1/shared-links "$S2" | j 'j.links.length === 0')"
check "shared links: someone else can't change or stop one" "$([ "$(appc PUT "/app/v1/shared-links/$SL" "$S2" '{"box":"theirs"}')" = 404 ] && [ "$(appc DELETE "/app/v1/shared-links/$SL" "$S2")" = 404 ] && curl -s "$BASE/shared-links/$SL" | j "j.box === 'locked-two'")"
check "shared links: making one needs an account, and something locked" "$([ "$(appc POST /app/v1/shared-links "" '{"box":"x"}')" = 401 ] && [ "$(appc POST /app/v1/shared-links "$S1" '{"box":"{\"kind\":\"note\"}"}')" = 400 ] && echo true)"
node -e 'process.stdout.write(JSON.stringify({ box: "a".repeat(+process.argv[1]) }))' 1000000 > "$TMP/big"; node -e 'process.stdout.write(JSON.stringify({ box: "a".repeat(+process.argv[1]) }))' 1000001 > "$TMP/bigger"
bl=$(appc POST /app/v1/shared-links "$S1" "@$TMP/big"); BL=$(j 'j.id || ""' < "$TMP/app")
check "shared links: the longest one there can be goes up and comes back whole; one longer is refused" "$([ "$bl" = 200 ] && curl -s "$BASE/shared-links/$BL" | j 'j.box.length === 1000000' | grep -q true && [ "$(appc POST /app/v1/shared-links "$S1" "@$TMP/bigger")" = 400 ] && echo true)" "$bl"
check "shared links: stopping one takes it down at once" "$([ "$(appc DELETE "/app/v1/shared-links/$SL" "$S1")" = 200 ] && [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/shared-links/$SL")" = 404 ] && app GET /app/v1/shared-links "$S1" | j "j.links.length === 1")"
check "shared links: deleting the account takes the rest down" "$([ "$(appc DELETE /app/v1/account "$S1")" = 200 ] && [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/shared-links/$BL")" = 404 ] && echo true)"
check "shared links: a made-up one is just not there" "$([ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/shared-links/nope")" = 404 ] && [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/shared-links/AAAAAAAAAAAAAAAAAAAAAA")" = 404 ] && echo true)"
appc DELETE /app/v1/account "$S2" >/dev/null

# ------------------------------------------------------------ logging in
THEM="$(var LOGIN_HOST)"
if [ -n "$THEM" ]; then
  node "$ROOT/scripts/login-stand-in.mjs" "${THEM##*:}" >/dev/null & THEM_PID=$!
  sleep 1
  DEV_ADMIN_SECRET="$DEV_ADMIN_SECRET" node "$ROOT/scripts/login-smoke.mjs" "$BASE" "$THEM" "$(var REVIEWER_EMAIL)" "$(var REVIEWER_PASSWORD)" >"$TMP/login" 2>&1 || echo "FAIL  login: it stopped early" >>"$TMP/login"
  cat "$TMP/login"
  PASSES=$((PASSES + $(grep -c '^PASS' "$TMP/login"))); FAILS=$((FAILS + $(grep -c '^FAIL' "$TMP/login")))
  kill "$THEM_PID"; wait "$THEM_PID" 2>/dev/null
fi

dev DELETE "/dev/tokens/$CR_AGENT" >/dev/null; dev DELETE "/dev/tokens/$U2A?user_id=$U2" >/dev/null
dev DELETE /dev/devices >/dev/null; dev DELETE "/dev/devices?user_id=$U2" >/dev/null
dev POST /dev/consent '{"granted":false}' >/dev/null

# clean up the smoke agents (keeps re-runs tidy)
for t in "$RO" "$AP" "$DL"; do dev DELETE "/dev/tokens/${t: -4}" >/dev/null; done

echo "== $PASSES passed, $FAILS failed"
[ "$FAILS" = 0 ]
