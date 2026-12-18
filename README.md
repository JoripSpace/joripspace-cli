# JoripSpace CLI

## What's new in 0.10.0

- Use `joripspace status --all --issues-only` to list projects with issues and `joripspace doctor` to check which project your working directory is linked to.
- Review changes and deployment targets with `joripspace diff` and `joripspace deploy --dry-run`, then check the deployed project with `joripspace verify`.
- Restore a database to a point in time, export a database, download storage files, and create, download and verify ZIP backups.
- Fixed an issue where files saved via `env.STORAGE` in a Worker were missing from `joripspace storage list`.

## Approval links in 0.8.0

CLI 0.8.0 uses browser approval links for new connections. Existing valid CLI logins and MCP OAuth sessions are reused. Only the server retains code APIs for previously released clients.

For a new connection, run:

```sh
joripspace login --no-open --json --cwd PROJECT_ROOT
```

The CLI checks server support and emits an `approval_pending` JSON event to **stderr** containing a five-minute `approval_url` and `next_action`. Show that link to the user and keep the same process running. The user signs in, checks the account and approves; no code is copied. Interactive `login` opens the browser unless `--no-open` is set. With `--json`, the CLI prints the link without opening a browser. The CLI then stores the credential and writes one final JSON result to **stdout** with `status`, `next_action` and, when a project is selected, `next_command`. Never print credentials or the private polling secret; that secret stays in process memory.

Current CLI login uses approval links only. Unsupported servers and errors stop login without switching authentication methods. Existing valid logins are reused. The server retains old code APIs only for previously released clients.

MCP uses the existing `start_login` to issue approval links and check them with `request_id` in the same initialized MCP session. Follow status, next_action, next_tool and interval; after connection call start_project_session without tokens. No code entry is required.


**JoripSpace — Build and deploy web apps with AI agents. Powered by Cosmosfarm.**

The official command-line client for JoripSpace. Connect a project, deploy your app, and manage its database, files, Secrets, and realtime services from your terminal or coding agent.

The CLI runs on Windows, macOS, and Linux with **Node.js 18 or later and npm**. It runs directly in Node.js, so you do not need a TypeScript compiler or native build tools to install it.

[Website](https://joripspace.com) · [Documentation](https://joripspace.com/en/docs/) · [CLI reference](https://joripspace.com/en/docs/cli/) · [GitHub](https://github.com/JoripSpace/joripspace-cli) · [Support](mailto:support@cosmosfarm.com)

## Install and update

Install the CLI, then check the version your terminal runs:

```sh
npm install -g @joripspace/cli@latest
joripspace --version
```

To update an existing installation, run the same install command again. Global installations do not update automatically. You can check the latest published version with:

```sh
npm view @joripspace/cli@latest version
```

If the version stays the same after an update, your terminal may still be using an older installation. Check its location with `Get-Command joripspace -All` in PowerShell or `command -v joripspace` on macOS and Linux. For an npm installation, `npm root -g` shows the directory containing `@joripspace/cli/bin/joripspace.js`, which you can run with Node.

You can also run the CLI without a global installation:

```sh
npx -y @joripspace/cli@latest --help
npx -y @joripspace/cli@latest start PROJECT --json
```

This selects the latest published npm release. Replace `PROJECT` with your existing project name. Installing the package does not log you in or change your project settings.

## Connect a project

Open your project folder and run:

```sh
joripspace login
joripspace projects
joripspace start PROJECT --json
```

The login command opens an approval link in your browser. Sign in if needed, check the account and approve the connection. Keep the command running until it confirms the connection, then run `start` for the selected project. For an agent, use `login --no-open --json`; the pending approval link is emitted to stderr.

`start` connects an existing project. It also prepares the project instructions for your agent and synchronizes source files when required by the connection. To create a project first, see [Create a project](#create-a-project) below.

To work in another folder, add `--cwd`. Quote paths that contain spaces:

```sh
joripspace start my-app --cwd "my project" --json
joripspace get --cwd "my project" --json
```

Without `--cwd`, the CLI uses the current folder and searches its parent folders for a project connection. The connected project name is recorded in `.joripspace/project`.

## Work with a coding agent

Use an agent that can run terminal commands, edit files, and access the network. You can send it this prompt after replacing `PROJECT` with your project name:

```text
Help me get started with JoripSpace project "PROJECT".
1. Install or update the official CLI with npm install -g @joripspace/cli@latest.
   Compare the version that actually runs with the latest version on npm.
   If an older executable is still selected, find and use the updated npm CLI.
2. Run joripspace start PROJECT --json and read its onboarding guide
   and the project instruction files to complete the connection.
3. Review the existing project and explain the next steps for my task.
```

If approval is needed, run the returned login_command, show its approval_url and wait for the connected result, then run resume_command. No code entry is required:

```sh
joripspace login --no-open --json
joripspace start PROJECT --json
```

The CLI connection works without a plugin or MCP setup. If you also use MCP, its client has a separate sign-in process. Reuse a saved CLI login or complete the CLI connection flow when switching between them. See the [MCP connection guide](https://joripspace.com/en/docs/mcp/) for client setup and tool details.

### Project instructions

`start` retrieves the current guide from the project server and writes it into a marked JoripSpace section in `AGENTS.md`. New files place `User instructions` first, followed by `JoripSpace managed instructions`. Existing user content is preserved, and `CLAUDE.md` keeps a reference to `AGENTS.md`.

Your agent can use the returned guide immediately. If it does not load project files automatically, ask it to read the listed files in the current conversation. No agent restart is needed for this workflow.

The guide explains how to find relevant CLI help, MCP tools, and task guidance as needed. You do not have to copy every command option into your project instructions. The [task workflows](https://joripspace.com/en/docs/agent-workflows/) show how to use these tools for deployment, database changes, service connections, and reports.

## Repeatable app deployment

For a direct-deployment project, build the app and identify the bundled Worker entrypoint and assets.
For example, when the output is `dist/worker.js`, deploy the output directory:

```sh
npm run build
joripspace deploy --cwd . --dir dist --entrypoint worker.js --label "Update app" --json
```

The entrypoint is relative to `--dir`. Select the output directory even when `dist` is ignored at the project root;
do not remove credential ignore rules or upload an unbundled source that imports excluded `node_modules`.
Record the verified command in the app's `package.json` so subsequent deployments reuse it:

```json
{
  "scripts": {
    "build": "node build.mjs",
    "joripspace:deploy": "npm run build && npx --yes @joripspace/cli@latest deploy --cwd . --dir \"dist\" --entrypoint \"worker.js\""
  }
}
```

Merge this into the existing scripts, preserving custom commands and using the actual build output paths.
When deployment is requested, run `npm run joripspace:deploy -- --label "Describe the change"`.
The build must succeed before upload. Check deployment status and the production root and changed routes afterward.
GitHub-connected projects use their configured workflow and trigger instead of this direct-deployment script.

The source tree also implements `deploy --prepare --dir dist --entrypoint worker.js --json`, which validates
the built output and saves that script without deploying. This option is available in 0.7.0 and later; check the executing
CLI's `deploy --help` before using it. Existing published CLIs can use the manual script above.

## Refresh guidance without changing app source

In CLI 0.9.0 and later, use the guide-only option to retrieve current instructions from the project server:

```sh
joripspace start PROJECT --guide-only --json
```

This updates only the JoripSpace managed block in `AGENTS.md`, the `CLAUDE.md` import and the canonical project marker. User instructions, notes and examples outside the managed block are preserved. It does not synchronize application source, restore deployments or migrate legacy files. A normal `start` can synchronize source, so use `--guide-only` when you only need to refresh instructions.

Authenticated MCP clients use `prepare_project_workspace` with `guide_only: true` for the same server-managed instructions. The legacy `/onboarding.md` URL is not used for refresh. An older CLI needs a one-time upgrade to use `--guide-only`; later guide content changes require only a server update and a project guide refresh.

The guide tells agents to check for updates at the start of each new task, when resuming a session or compacted context, at major phase transitions during long-running work and immediately before deployment. These checks are performed by the agent during its work; they are not background polling or server pushes. After an update, the agent rereads `AGENTS.md` and continues to follow the preserved user instructions.

## Find a command

Start with the CLI help, then open the help for the command you want to use:

```sh
joripspace --help
joripspace deploy --help
joripspace report --help
```

| Task | Commands |
| --- | --- |
| Connect and inspect a project | `login`, `start`, `projects`, `get`, `project pull`, `doctor` |
| Check project health | `status`, `status --all`, `status --all --issues-only` |
| Check a deployment | `diff`, `deploy --dry-run`, `verify` |
| Deploy and inspect history | `deploy`, `deployments`, `deployment get`, `deployment pull`, `rollback` |
| Find and install templates | `templates`, `template list`, `install-template`, `template pull` |
| Work with a database | `db schema`, `db query`, `db migrate`, `db check`, `db export` |
| Restore a database to a point in time | `db restore-point`, `db restore` |
| Manage stored files | `storage list`, `storage get`, `storage put`, `storage delete`, `storage pull` |
| Manage ZIP backups | `backup create`, `backup list`, `backup download` |
| Save and restore work | `checkpoint save`, `checkpoint list`, `checkpoint restore`, `checkpoint deploy` |
| Manage Secrets | `secret list`, `secret generate`, `secret set`, `secret update` |
| Manage realtime services | `realtime-v2 status`, `realtime-v2 activate`, `realtime-v2 keys` |
| Connect domains, schedules, and mail | `domain`, `cron`, `mail` |
| Inspect errors and usage | `events`, `events --since 1h`, `usage-summary`, `usage-breakdown` |
| Prepare GitHub workflows or find guidance | `github prepare`, `knowledge search` |
| Report a problem or suggest an improvement | `report`, `feedback` |
| Identify or revoke a connection token | `tokens current`, `tokens revoke` |

Before using `deploy --dry-run`, run `joripspace deploy --help` and confirm it lists `--dry-run`. Older versions may ignore the flag and deploy the app.

The [CLI reference](https://joripspace.com/en/docs/cli/) covers the command groups and common options. GitHub source synchronization and template Git history features also require Git.

## Report a problem or suggest an improvement

Use `report` while connected to the relevant project. Choose `problem` for a general issue, `bug` for a defect, or `feedback` for an improvement idea:

```sh
joripspace report --project PROJECT --category bug --summary "Deployment status is incorrect" --details "Steps to reproduce the issue" --json
joripspace feedback --project PROJECT --summary "Add deployment history filters" --expected "Search by label" --json
```

A summary is required. You can add context with `--details`, describe the desired and current behavior with `--expected` and `--actual`, or include an error code with `--error-code`. CLI, Node.js, and OS information is attached automatically.

Review the content before sending and leave out credentials, personal data, and private source code. If you are working with an agent, ask it to submit the report when you are ready. A successful response includes the report ID, `report_id`. If the response is interrupted, the report may already have been received, so avoid sending the same report repeatedly.

`feedback` is a CLI 0.8.0 wrapper for `report --category feedback`. It shares the same options, authentication, submission and response. Use `feedback --help` for details. Older CLIs can use `report --category feedback`, available since 0.6.1. MCP agents also submit feedback through the CLI.

## Revoke an exposed connection token

If a connection token has been exposed, you can disable it on the server. First check its ID, then revoke the current token:

```sh
joripspace tokens current
joripspace tokens revoke --current
```

`tokens current` shows the ID without revealing the token value. Revoking the token ends the current connection and any MCP sessions using the same token. Run `joripspace login` to approve a new connection.

To revoke a token from an older connection, sign in with another valid token in the same account and specify the exact ID:

```sh
joripspace tokens revoke --token-id TOKEN_ID
```

Check the target ID before running the command. You can also disable tokens on the API token page in your web profile. These CLI commands are available in 0.6.1 and later. `logout` removes a saved local login; it does not revoke the server token.

## Saved logins

The CLI saves new logins in Windows Credential Manager, macOS Keychain, or Linux Secret Service when available. You can reuse that login across project folders under the same OS account. The project's Git-ignored `.env.joripspace` then contains only connection details such as the API URL, account ID, and connection source. An ordinary application `.env` file is not used for CLI authentication.

If an OS credential store is unavailable before saving, the CLI stores the token in the selected project's `.env.joripspace` instead. This fallback is used only for that project. Keep the file out of Git, deployments, and checkpoints. The login response identifies the storage method as `os-credential-store` or `project-env-fallback`.

If an OS credential write or verification fails, login stops without creating a file fallback. Once the store is available, running `login` can move an existing project-file token into it and remove the token from the file.

`logout` removes the saved token entries in the current project file and the matching OS credential when available. Because an OS login is shared, removing it also affects other folders that use it. Other legacy folders and credentials supplied through environment variables are separate. A later OS login can be reused across folders, including folders where you previously logged out.

For automation, supply `JORIPSPACE_API_TOKEN` and its matching `JORIPSPACE_API_URL` through the process environment. The default API address is `https://api.joripspace.com`; `--api-url` can select another endpoint. Existing project markers, `--project`, environment authentication, and legacy credential migration remain supported.

## Project Secrets

If your app needs a random value, such as a session signing key, generate one without displaying it:

```sh
joripspace secret generate --name SESSION_SECRET --json
joripspace secret list --json
```

An existing active value is preserved. For a key issued by an external provider, use `secret set --name API_KEY --value-stdin --json`, or its alias, `secret update`. Pass the exact value through standard input rather than command arguments, chat, logs, source, or temporary project files. Input must be 1–5120 UTF-8 bytes; whitespace and newlines are preserved. Secret values are never returned.

### Let the user enter a value

When the user needs to supply a value, prepare a link for the required key:

```sh
joripspace secret list --project PROJECT --name SECRET_NAME --json
```

This reads the registered key metadata without creating or changing a value. Show the returned `secret_management_url` as a clickable link and explain what the value is needed for. The page opens with the key selected and the value field focused. The user enters the value and selects **Save**, or **Update** when replacing an existing value. Values do not belong in chat or URLs. Do not generate a placeholder for a value the user must supply.

After the user confirms saving, run the same command again. Confirm that the key is registered; for a replacement, require `updated_at` to be newer than the initial `secret_entry.previous_updated_at`. Then test the feature that uses the value. The API's `active` status means the key is registered; it does not prove the application is using it or that an external service connection works.

`secret_entry.verify_with` supplies CLI arguments and the existing MCP `list_secrets` call for this check. MCP accepts the same optional `name` argument. Keep the initial replacement timestamp until verification is complete.

The Secret page also provides **Change** and **Delete** for each key. Change opens that key's value field; deletion requires confirmation. Secret deletion remains a web operation. All changes require project access and a valid, non-reserved key name.

## Create a project

To create a new Free project, run `joripspace create --name my-app --json` first. It returns all three required agreements
in English with the Korean web originals. Login is verified with the server before any agreements are shown;
missing or revoked credentials stop creation. Agents must present the agreements faithfully in the user's language
and obtain explicit consent before rerunning with `--agree-noncommercial --agree-billing --agree-retention --json`. Interactive
terminals ask each agreement separately. `--yes` cannot replace consent. Web/server name restrictions and uniqueness
checks apply. Creation does not link or change local project source; use `start` separately when requested.

## JSON output and agent integrations

Add `--json` for structured output without browser launch or interactive prompts. Successful results go to stdout, and errors go to stderr. Existing result fields and exit codes `0`, `1`, and `2` are preserved. The shared agent guide is English; CLI notices and prompts follow the OS locale, using Korean for `ko` and English otherwise. JSON field names and error codes remain unchanged. Agreement payloads retain the English text and Korean originals so agents can explain them in your conversation language.

The `onboarding` object provides `schema_version`, `instructions`, `read_files`, `invocation`, and `commands`. When authentication is required, `error.details.onboarding` contains login and resume steps; the full project guide is retrieved after authentication.

For tools that accept a command and argument list, run `invocation.command`, append CLI arguments after `invocation.args`, and use `invocation.cwd` as the working folder. With an npm installation, this runs Node with the absolute JavaScript entrypoint. The `executable`, `login_command`, `resume_command`, and `install_command` fields remain available for existing integrations. In PowerShell, use `&` before a quoted executable path.

If an interactive connection cannot open a browser, open the printed URL yourself. Interactive `start` uses Windows `cmd.exe`, macOS `open`, or Linux `xdg-open` for that step.

## What's new in 0.6.1

- Submit improvement suggestions with `report --category feedback` and read the dedicated `report --help`.
- Identify the current connection token and revoke exposed tokens with `tokens current` and `tokens revoke`.
- Keep user instructions separate from the managed JoripSpace section in `AGENTS.md`, with existing user content preserved.
- The onboarding guide now asks your coding agent to check the running CLI version against npm, use the CLI when available, and keep CLI and MCP logins separate.
- Find current command options and task guidance as needed, with links to the public CLI, MCP, and workflow documentation.

## Development and package verification

This repository works independently of the platform repository and runs without a compilation step. To check the source and package:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:package
```

The package's `prepack` check validates metadata, JavaScript syntax, the Node shebang, and executable permissions. There are no installation lifecycle hooks.

`test:package` builds a tarball in `.artifacts/` and checks its contents, hashes, licenses, and permissions. It then verifies clean installation, npx, npm exec, arguments, output, exit codes, working folders, cancellation, and saved login reuse against a local mock API. Temporary test folders include paths with spaces and Korean characters. Production projects and real user credentials are not used.

Set `JORIPSPACE_BASELINE_CLI` to an original `bin/joripspace.js` to compare against that CLI. Otherwise, comparisons use this repository's source. To try the tarball before publishing:

```sh
npm exec --yes --package="/absolute/path/joripspace-cli-VERSION.tgz" -- joripspace --help
```

Replace `VERSION` with the tarball version. On Windows, use a path such as `C:/path/to/joripspace-cli-VERSION.tgz`. See the [release guide](https://github.com/JoripSpace/joripspace-cli/blob/main/docs/release.md) for the local publishing procedure. Package checks and npm publishing run locally; this repository does not use GitHub Actions for them.

## License

JoripSpace CLI is available under the [MIT License](LICENSE).

Copyright (c) 2026 Cosmosfarm Software

Use of the JoripSpace cloud service is subject to separate service terms and pricing plans. Platform server, administration, and infrastructure code are not included in this CLI distribution. Included Worker examples are public customer templates.

Third-party dependencies retain their original licenses and copyrights. See [Third-party notices](THIRD_PARTY_NOTICES.md) for the preserved license texts.

## Support

- Documentation: [CLI reference](https://joripspace.com/en/docs/cli/) · [MCP connection and tools](https://joripspace.com/en/docs/mcp/) · [Task workflows](https://joripspace.com/en/docs/agent-workflows/)
- Platform problems and suggestions: use `joripspace report` from a connected project.
- CLI repository issues: [GitHub Issues](https://github.com/JoripSpace/joripspace-cli/issues)
- Email: [support@cosmosfarm.com](mailto:support@cosmosfarm.com)
