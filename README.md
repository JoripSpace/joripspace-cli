# JoripSpace CLI

Deploy a web app, restore its editable source on another machine, and publish your next change. You can start in the CLI and continue with an MCP agent, or use the CLI to pick up work an agent deployed.

[Get started](#install-and-update) · [Restore a version](#resume-work-from-a-deployment) · [Deploy](#deploy-and-verify) · [Agent setup](#work-with-a-coding-agent) · [Commands](#find-a-command)

[CLI reference](https://joripspace.com/docs/cli/) · [Agent workflows](https://joripspace.com/docs/agent-workflows/) · [GitHub](https://github.com/JoripSpace/joripspace-cli) · [What's new](#update-history) · [Support](#support)

## Install and update

You need Node.js 18 or later and npm on Windows, macOS, or Linux. Use the same command to install or update the CLI.

```sh
npm install -g @joripspace/cli@latest
joripspace --version
```

To try the CLI without installing it globally, run `npx -y @joripspace/cli@latest --help`.

## Connect a project

Sign in and choose a project. Keep the terminal open while you review the account and approve the connection in your browser.

```sh
joripspace login
joripspace projects
```

Replace `PROJECT` in the examples with the project slug from `joripspace projects`. If you need a new project, see [Create a project](#create-a-project). For an existing project, choose **one** starting point.

| Where you're starting | Command | What happens |
| --- | --- | --- |
| A new machine or agent VM | `joripspace project pull --project PROJECT --cwd EMPTY_FOLDER --json` | Retrieves the project in an empty folder outside an existing Git checkout. |
| A specific deployed version | [Restore a deployment](#resume-work-from-a-deployment) | Opens the version you select in a separate folder. The live app keeps running. |
| An existing project folder | `joripspace start PROJECT --json` | Connects the folder and prepares instructions. This can also synchronize source files. |
| A connected folder with local edits | `joripspace start PROJECT --guide-only --json` | Refreshes instructions and the project marker without synchronizing app source. |

Run the following checks **inside the project folder**. If you used `project pull`, first change into the folder you selected.

```sh
joripspace get --json
joripspace doctor --json
```

Check the project name before you make changes. The CLI looks for `.joripspace/project` in the current folder and its parents. Use a separate folder per project. Pass `--cwd "path to project"` to select a folder from elsewhere.

## Resume work from a deployment

Use `project pull` to set up a fresh workspace with the project's current source. Use `deployment pull` when you want to edit a particular release. **Restoring files leaves the live app, database and user uploads unchanged.**

### Restore a specific version

List deployments and copy the `deployment_id` of the successful version you want to edit.

```sh
joripspace deployments --project PROJECT --json
```

Replace `DEPLOYMENT_ID` below. Run these commands from the directory where you want to create the new folder.

```sh
mkdir restored-app
joripspace deployment pull --project PROJECT --deployment DEPLOYMENT_ID --cwd restored-app --json
cd restored-app
joripspace start PROJECT --guide-only --json
```

`--guide-only` refreshes the project marker and agent instructions while keeping the version you selected. If you pull into a folder with conflicting files, the CLI stops. Use `--force` only when you intend to replace those files. The CLI backs them up outside the project first.

### Edit and redeploy

1. Open the restored source. For example, if the project built `src/index.ts` into `dist/worker.js`, edit `src/index.ts`.
2. Reinstall dependencies using the project's lockfile. For an npm project with `package-lock.json`, run `npm ci`. Make your changes and run the project's tests.
3. Check whether someone else has deployed since your starting point.

```sh
joripspace diff --project PROJECT --base-deployment DEPLOYMENT_ID --json
```

If a newer version is live, review those changes before publishing. Otherwise, [build and deploy](#deploy-and-verify) using the same deployment ID.

### Switch between the CLI and MCP

| Task | CLI | MCP |
| --- | --- | --- |
| Find a successful deployment | `deployments` | `list_deployments` |
| Restore its source | `deployment pull` | `get_deployment_source` |
| Save work without publishing | `checkpoint save` | `create_checkpoint` |
| Restore a checkpoint | `checkpoint restore` | `restore_checkpoint` |

For a [connected MCP agent](https://joripspace.com/docs/mcp/), try this prompt.

> Restore deployment DEPLOYMENT_ID of PROJECT into an empty folder. Verify the files, install dependencies from the lockfile and run the build. Show me which source files I should edit. Leave the live app unchanged.

The MCP archive helpers use Python 3 and need a writable workspace and network access to JoripSpace. The agent also needs the project's build tools. Keep temporary upload and restore URLs private.

## Save and restore a checkpoint

Save unfinished work before a large edit. Review the files and ignore rules first. Keep secrets and private files out of the archive.

```sh
joripspace checkpoint save --project PROJECT --label "Before navigation changes" --json
joripspace checkpoint list --project PROJECT --json
```

To restore a checkpoint, run this command in the target folder. It lists the proposed changes without applying them.

```sh
joripspace checkpoint restore --project PROJECT --checkpoint CHECKPOINT_ID --json
```

**Review `additions`, `overwrites`, `deletions` and `protected_files_skipped` before applying.** A checkpoint can replace or remove local files. To apply the changes, run

```sh
joripspace checkpoint restore --project PROJECT --checkpoint CHECKPOINT_ID --apply --json
```

## Deploy and verify

For a GitHub-connected project, follow its configured branch or release workflow. For a direct deployment, work in the connected project folder. The example assumes your build produces `dist/worker.js`. Use your project's build command and output paths.

### Keep the project editable

Run the CLI from the connected project root. When you deploy a build folder inside that root, such as `--dir dist`, the CLI packages the build output and a separate snapshot of the original project.

- Keep source files, build scripts, dependency manifests, lockfiles and assets in the workspace. Check `.gitignore`, `.ignore`, `.joripspaceignore` and nested `.gitignore` files for rules that exclude required files.
- Keep credentials out of source and build output. Use [Project Secrets](#project-secrets) for runtime keys.
- A single-file deployment with `--source` includes only that file. A compiled bundle alone cannot recover source files that were never uploaded.

### Check before deploying

```sh
joripspace deploy --help
joripspace diff --project PROJECT --json
```

**Confirm that the help lists `--dry-run` before continuing.** Older versions can ignore the flag and deploy the app. See [Troubleshooting](#troubleshooting) if it's missing.

`diff` compares deployment versions. Review local edits separately. If you restored a specific version, pass its ID with `--base-deployment`.

```sh
npm run build
joripspace deploy --dry-run --project PROJECT --dir dist --entrypoint worker.js --label "Check build" --json
```

The entrypoint is relative to `--dir`. For an archive, `--dry-run` prepares the ZIP locally. Check `file_count`, `archive_bytes` and `entrypoint`. The server validates the snapshot during the actual deployment.

To save a reusable deployment script in `package.json`, use `deploy --prepare` separately from `--dry-run`.

### Publish a reviewed build

The following command deploys the app. Replace `DEPLOYMENT_ID` with the ID you reviewed. If another deployment goes live first, the server rejects this request. For the first deployment of an empty project, use `--base-deployment none`.

```sh
joripspace deploy --project PROJECT --dir dist --entrypoint worker.js --base-deployment DEPLOYMENT_ID --label "Update app" --json
```

Save the returned `deployment_id` so you can restore this version later. For a build directory deployment, check `source_file_count` to see how many original files were included. Test the routes you changed. Replace `/api/health` with a route your app serves.

```sh
joripspace deployments --project PROJECT --json
joripspace verify --project PROJECT --path /api/health --json
```

If the connection dropped during upload, inspect the deployment history before retrying. The server may already have completed the deployment.

## Work with a coding agent

Give the agent a terminal, network access and a workspace. For a first inspection, try this prompt.

> List my JoripSpace projects and show me which ones have issues. For PROJECT, check the workspace connection, current deployment and errors from the last hour. Summarize what you found. Ask me before changing files, restoring data or deploying.

### Sign in from a VM

```sh
joripspace login --no-open --json
```

1. Watch stderr for the `approval_pending` event. Show the user its `approval_url`. The link expires in five minutes.
2. Keep the same process running while the user signs in and approves the connection in their browser.
3. Read the final JSON result from stdout. If `start` requested authentication, run the returned `resume_command` after login succeeds.

Reuse a valid login. Keep tokens and the private polling secret out of chat and logs. The CLI works independently of MCP. If your agent also uses MCP, follow the [MCP connection guide](https://joripspace.com/docs/mcp/) for that session.

### Read instructions and JSON results

`start` updates the managed section of `AGENTS.md` and the reference in `CLAUDE.md`. Keep your own instructions outside the managed section. After a refresh, have the agent reread the files listed in `onboarding.read_files`.

- Use `--json` for noninteractive commands. Parse stdout separately from stderr and check the exit code. Login can emit progress on stderr before it succeeds.
- Read `onboarding.instructions` for the project guide. If authentication is required, look in `error.details.onboarding` for the login and resume commands.
- For tools that accept an argument array, run `invocation.command` in `invocation.cwd` with `invocation.args` followed by your CLI arguments. This keeps paths with spaces intact.

## Monitor projects

```sh
joripspace status --all --issues-only --json
joripspace status --project PROJECT --json
joripspace events --project PROJECT --since 1h --event-type error --json
```

The first command lists projects that need attention. If it returns a `next_cursor`, pass that value with `--cursor` on the same command to continue. Use `status --all` for a full overview. If a status result has `partial: true`, inspect `errors` to see which checks failed.

## Back up a database or storage

Choose the data you need. Each command creates a backup and downloads a ZIP file. Use a new filename in a private folder outside the project.

```sh
joripspace db export --project PROJECT --out database.zip --json
joripspace storage pull --project PROJECT --out storage.zip --json
```

To download an existing backup, find its ID first. Use `--cursor` to continue through a long list.

```sh
joripspace backup list --project PROJECT --json
joripspace backup download --project PROJECT --backup BACKUP_ID --out backup.zip --json
```

The CLI refuses to overwrite an existing file. It checks the download size and verifies the SHA-256 digest when the server supplies one.

## Restore a database to a point in time

Replace `TIMESTAMP` with an ISO 8601 date and time including the time zone, such as `2026-12-18T09:30:00+09:00`. Choose a time inside the project's recovery window. This first command checks availability without changing the database.

```sh
joripspace db restore-point --project PROJECT --timestamp TIMESTAMP --json
```

**Restoring replaces the entire database.** It leaves deployed code and storage files unchanged. Confirm the project, timestamp and time zone with the owner before proceeding. Use the same project name in both flags.

```sh
joripspace db restore --project PROJECT --timestamp TIMESTAMP --confirm-project PROJECT --json
```

After the restore completes, run `joripspace db check --project PROJECT --json` and verify the affected records in your app.

## Create a project

To create a new Free project, run `joripspace create --name my-app --json` first. It returns all three required agreements
in English with the Korean web originals. Login is verified with the server before any agreements are shown;
missing or revoked credentials stop creation. Agents must present the agreements faithfully in the user's language
and obtain explicit consent before rerunning with `--agree-noncommercial --agree-billing --agree-retention --json`. Interactive
terminals ask each agreement separately. `--yes` cannot replace consent. Web/server name restrictions and uniqueness
checks apply. Creation does not link or change local project source; use `start` separately when requested.

## Project Secrets

For a random session key, run the following commands. An existing active value is preserved.

```sh
joripspace secret generate --project PROJECT --name SESSION_SECRET --json
joripspace secret list --project PROJECT --json
```

For a provider-issued key, let the user enter it directly. Replace `SECRET_NAME` with the required key name.

```sh
joripspace secret list --project PROJECT --name SECRET_NAME --json
```

Share the returned `secret_management_url` with the user. After they save the value, repeat the command. For a replacement, compare `updated_at` with the original `secret_entry.previous_updated_at`. Test the feature that uses the key. The `active` status only confirms registration.

For automation, pipe the exact value from a trusted secret manager to `joripspace secret set --project PROJECT --name SECRET_NAME --value-stdin --json`. Input accepts 1–5120 UTF-8 bytes and preserves whitespace, including trailing newlines. Keep values out of command arguments, chat, logs and project files. Delete a key from the project's Secrets page.

## Saved logins

The CLI stores credentials in Windows Credential Manager, macOS Keychain or Linux Secret Service when available. A saved OS login works across folders under the same OS account.

On a VM without a credential store, check the login result. `project-env-fallback` means the token is stored in that project's `.env.joripspace`. Exclude this file from Git, deployments and checkpoints. If a credential store write or verification fails, login stops. Run `login` again when the store is available to migrate a project-file token.

For automation, inject `JORIPSPACE_API_TOKEN` and its matching `JORIPSPACE_API_URL` into the process environment. The default endpoint is `https://api.joripspace.com`. The CLI ignores the app's ordinary `.env` file for authentication.

### Revoke an exposed connection token

Run `joripspace tokens current` to check the ID without displaying the value. To disable that token on the server, run `joripspace tokens revoke --current`. This ends sessions that use the token, including any shared MCP sessions. Sign in again with `joripspace login`.

For an older connection, verify the target ID and use `joripspace tokens revoke --token-id TOKEN_ID` from another valid connection on the same account. To remove local credentials only, run `joripspace logout`. Removing a shared OS login affects other folders using it.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| A command or flag is missing | Compare `joripspace --version` with `npm view @joripspace/cli@latest version`. Run the install command again to update. |
| Your shell still runs an older CLI | Use `Get-Command joripspace -All` in PowerShell or `command -v joripspace` on macOS and Linux to find the executable. |
| Login appears to be waiting on a VM | Read stderr for the approval link. Keep the process alive until approval finishes. |
| The folder points to the wrong project | Check `.joripspace/project`, including parent folders. Run `joripspace doctor --project PROJECT --json` in the intended folder. |
| Only the compiled bundle was restored | Check the deployment ID. Look for a deployment or checkpoint that includes the original source snapshot. |
| A required file is missing | Check the source folder and ignore rules used when the snapshot was created. Restore into an empty folder to rule out local conflicts. |
| Your deployment was rejected after another deployment | Run `joripspace diff --project PROJECT --json` and review the new deployment before retrying. |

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

## Report a problem or suggest an improvement

Review the report before sending. Remove credentials, personal information and private source code. The CLI includes its version, Node.js version and operating system automatically.

```sh
joripspace report --project PROJECT --category bug --summary "Deployment status is incorrect" --details "Steps to reproduce the issue" --json
joripspace feedback --project PROJECT --summary "Add deployment history filters" --expected "Search by label" --json
```

Save the returned `report_id`. If the connection drops, check whether the report arrived before sending it again. For more options, run `joripspace report --help`.

## Client details sent with requests

Requests to JoripSpace include the CLI version, the operating system (`windows`, `macos`, `linux` or `other`) and the name of the AI agent running the command when it can be recognized, such as `claude` or `cursor`. JoripSpace uses these details to find where connections and deployments fail. The CLI sends only these fixed names, never the environment variable values, folder names, prompts or source code used to detect them.

## Update history

### 0.12.0

Security update. Commands, options and output are unchanged.

- **Run only the installed Git on Windows.** A `git.exe` placed in the project folder is no longer started instead of the Git found on `PATH`.
- **Check downloaded folders safely.** Routine Git checks no longer run a file-monitor command configured inside the folder.
- **Protect Git and connection files from templates.** A template archive that contains `.git`, `.env.joripspace` or a JoripSpace project marker is rejected before any file is written.
- **Report the client environment.** Requests include the CLI version, operating system and recognized AI agent name.

### 0.11.0

- **Switch between the CLI and MCP.** Both use the same restore plan to put editable source files, configuration, lockfiles and binary assets back at their original paths.
- **Verify the source snapshot.** For new build snapshots, the server checks the file count and a SHA-256 digest covering the original paths and file contents. A mismatch stops the deployment.
- **Resume from a checkpoint.** When a checkpoint includes an original source snapshot, `checkpoint restore` restores it at the workspace root, brings back a missing `.gitignore` and preserves existing local ignore rules.

### 0.10.1

Updated this README with setup instructions for agent VMs, deployment checks, ZIP downloads and database recovery. CLI behavior is unchanged from 0.10.0.

### 0.10.0

- Inspect projects with `status --all --issues-only`, `doctor` and time-filtered events.
- Retrieve a project in an empty folder, compare deployments and check a build before deploying. Verify the result afterward.
- Check database integrity, restore to a selected time and download database or storage backups.
- Fixed missing entries in `storage list` for files written by Workers through `env.STORAGE`.

See [npm versions](https://www.npmjs.com/package/@joripspace/cli?activeTab=versions) for the full publication history.

## Development and package verification

From a checkout of [joripspace-cli](https://github.com/JoripSpace/joripspace-cli), run the following checks. The CLI runs directly in Node.js.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run test:package
npm pack --dry-run
```

The package test builds a tarball and checks its contents, licenses, installation, command arguments, output and exit codes against a local mock API. It also tests credential reuse, cancellation and paths containing spaces or Korean characters. Set `JORIPSPACE_BASELINE_CLI` to another CLI's `bin/joripspace.js` to compare versions.

See the [release guide](https://github.com/JoripSpace/joripspace-cli/blob/main/docs/release.md) for local publishing and registry verification.

## Support

For help with a project, see the [documentation](https://joripspace.com/docs/) or email [support@cosmosfarm.com](mailto:support@cosmosfarm.com). For issues in the CLI source, open a [GitHub issue](https://github.com/JoripSpace/joripspace-cli/issues).

## License

JoripSpace CLI is available under the [MIT License](LICENSE).

Copyright (c) 2026 Cosmosfarm Software

Use of the JoripSpace cloud service is subject to separate service terms and pricing plans. Platform server, administration, and infrastructure code are not included in this CLI distribution. Included Worker examples are public customer templates.

Third-party dependencies retain their original licenses and copyrights. See [Third-party notices](THIRD_PARTY_NOTICES.md) for the preserved license texts.
