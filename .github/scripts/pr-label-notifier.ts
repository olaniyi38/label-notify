import fs from "node:fs";

type PullRequestLabeledEvent = {
  action?: string;
  label?: {
    name?: string;
  };
  pull_request?: {
    number?: number;
  };
};

const labelRecipients: Record<string, string[]> = {
  bug: ["@sodiq38"],
};

const eventPath = process.env.GITHUB_EVENT_PATH;
const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;

if (!eventPath) {
  throw new Error("Missing GITHUB_EVENT_PATH");
}

if (!token) {
  throw new Error("Missing GITHUB_TOKEN");
}

if (!repository) {
  throw new Error("Missing GITHUB_REPOSITORY");
}

const payload = JSON.parse(
  fs.readFileSync(eventPath, "utf8"),
) as PullRequestLabeledEvent;
console.log("GitHub event payload:");
console.log(JSON.stringify(payload, null, 2));

const action = payload.action;
const label = payload.label?.name;
const prNumber = payload.pull_request?.number;

if (action !== "labeled") {
  console.log(`Skipping unsupported action: ${action ?? "unknown"}`);
  process.exit(0);
}

if (!label || !prNumber) {
  console.log("Missing label or pull request number in event payload");
  process.exit(0);
}

const recipients = labelRecipients[label];

if (!recipients || recipients.length === 0) {
  console.log(`No recipients configured for label: ${label}`);
  process.exit(0);
}

const [owner, repo] = repository.split("/");

if (!owner || !repo) {
  throw new Error(`Invalid GITHUB_REPOSITORY value: ${repository}`);
}

const body = `Tagging ${recipients.join(" ")} because the \`${label}\` label was added.`;

const response = await fetch(
  `https://api.github.com/repos/${owner}/${repo}/issues/${prNumber}/comments`,
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "pr-label-notifier",
    },
    body: JSON.stringify({ body }),
  },
);

if (!response.ok) {
  const errorText = await response.text();
  throw new Error(`GitHub API error ${response.status}: ${errorText}`);
}

console.log(`Commented on PR #${prNumber} for label "${label}"`);
