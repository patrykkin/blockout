# Start OpenCode 2 fully offline: no model catalog fetch, no free cloud models, no update check, no Claude Code files.
$env:OPENCODE_DISABLE_MODELS_FETCH = "1"
$env:OPENCODE_DISABLE_FREE_MODELS = "1"
$env:OPENCODE_DISABLE_AUTOUPDATE = "1"
$env:OPENCODE_DISABLE_CLAUDE_CODE = "1"
opencode @args
