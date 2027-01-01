# The one-line install

```sh
curl -fsSL https://biblecli.org/install.sh | sh                # a Mac or Linux
powershell -c "irm https://biblecli.org/install.ps1 | iex"     # Windows
```

Both do the same: get Node from nodejs.org and check it against the sums written in the script, get our package from npm,
see that it starts, and only then put it where you can type `bible`. Nothing is compiled, no package gets to run a script
of its own, and nobody is asked for a password.

| | Mac and Linux | Windows |
|---|---|---|
| The command, and its Node | `~/.local/share/bible-cli` | `%LOCALAPPDATA%\BibleCLI` |
| What you type | `~/.local/bin/bible` | `%LOCALAPPDATA%\BibleCLI\app\bible.cmd` |
| Your PATH | a line in your shell's own file, if it's needed | your own PATH, not the computer's |
| Take it away | `curl -fsSL https://biblecli.org/install.sh \| sh -s -- --uninstall` | `powershell -c "& ([scriptblock]::Create((irm https://biblecli.org/install.ps1))) -Uninstall"` |

Your study stays in `.bible-cli` in your own folder either way.

## Changing it

- `sh apps/bible-cli/install/try.sh` tries it in homes made for that. `try.ps1` is for a computer that's made for trying
  things. The workflow `install.yml` runs them on Macs, Windows and several kinds of Linux, and every Monday.
- `node apps/bible-cli/install/pin.mjs 24.24.0` changes which Node it brings.
- Keep both to plain ASCII: Windows PowerShell reads anything else wrong.
- The website has its own copy of the two scripts. A change here reaches people once it's copied there.
