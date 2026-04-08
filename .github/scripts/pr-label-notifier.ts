import fs from "node:fs";

type PullRequestLabeledEvent = {
  action?: string;
  label?: {
    name?: string;
  };
  pull_request?: {
    number?: number;
    user?: {
      login?: string;
    };
    requested_reviewers?: Array<{
      login?: string;
    }>;
  };
};

type NotificationTarget = "author" | "reviewers";

type LabelNotification = {
  notify: NotificationTarget;
  message: (recipients: string[]) => string;
};

const labelNotifications: Record<string, LabelNotification> = {
  reviewed: {
    notify: "author",
    message: (recipients) =>
      `${recipients.join(" ")}, this PR has been reviewed and is ready for your attention.`,
  },
  "ready to merge": {
    notify: "author",
    message: (recipients) =>
      `${recipients.join(" ")}, this PR is marked ready to merge.`,
  },
  "in-review": {
    notify: "author",
    message: (recipients) =>
      `${recipients.join(" ")}, this PR is now in review.`,
  },
  question: {
    notify: "author",
    message: (recipients) =>
      `${recipients.join(" ")}, there is a question on this PR. Please follow up here.`,
  },
  "requires review": {
    notify: "reviewers",
    message: (recipients) =>
      `${recipients.join(" ")}, this PR is waiting for review. Please take a look.`,
  },
  "requires-review": {
    notify: "reviewers",
    message: (recipients) =>
      `${recipients.join(" ")}, this PR is waiting for review. Please take a look.`,
  },
  blocked: {
    notify: "author",
    message: (recipients) =>
      `${recipients.join(" ")}, this PR is currently blocked.`,
  },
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
const prAuthorLogin = payload.pull_request?.user?.login;
const requestedReviewers =
  payload.pull_request?.requested_reviewers
    ?.map((reviewer) => reviewer.login)
    .filter((login): login is string => Boolean(login)) ?? [];

if (action !== "labeled") {
  console.log(`Skipping unsupported action: ${action ?? "unknown"}`);
  process.exit(0);
}

if (!label || !prNumber || !prAuthorLogin) {
  console.log(
    "Missing label, pull request number, or pull request author in event payload",
  );
  process.exit(0);
}

const notification = labelNotifications[label];

if (!notification) {
  console.log(`No notification configured for label: ${label}`);
  process.exit(0);
}

const [owner, repo] = repository.split("/");

if (!owner || !repo) {
  throw new Error(`Invalid GITHUB_REPOSITORY value: ${repository}`);
}

const recipients =
  notification.notify === "author"
    ? [`@${prAuthorLogin}`]
    : requestedReviewers.map((login) => `@${login}`);

if (recipients.length === 0) {
  console.log(`No ${notification.notify} available to notify for label: ${label}`);
  process.exit(0);
}

const body = notification.message(recipients);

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
