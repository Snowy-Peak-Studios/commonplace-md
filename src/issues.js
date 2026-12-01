// Read-only issue references and metadata. No task text is sent to an issue tracker.
export function issueReference(input) {
  if (input == null || input === "") return null;
  if (typeof input !== "string") throw Error("Use one GitHub issue address or owner/repo#number.");
  const text = input.trim();
  if (!text) return null;
  let owner, repo, number;
  if (/^https?:/i.test(text)) {
    let url;
    try { url = new URL(text); } catch { throw Error("Use a GitHub issue address or owner/repo#number."); }
    if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "github.com" || url.port || url.username || url.password) throw Error("Use an HTTPS issue address on github.com.");
    const m = /^\/([^/]+)\/([^/]+)\/issues\/(\d+)\/?$/.exec(url.pathname);
    if (!m) throw Error("Use an issue address, not a repository or pull request address.");
    [owner, repo, number] = m.slice(1);
  } else {
    const m = /^([^/\s]+)\/([^/#\s]+)#(\d+)$/.exec(text);
    if (!m) throw Error("Use a GitHub issue address or owner/repo#number.");
    [owner, repo, number] = m.slice(1);
  }
  if (!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(owner) || !/^[a-z0-9_.-]+$/i.test(repo) || [".",".."].includes(repo)
    || !Number.isSafeInteger(Number(number)) || Number(number) < 1) throw Error("The GitHub issue reference is invalid.");
  const n = Number(number), key = `${owner.toLowerCase()}/${repo.toLowerCase()}#${n}`;
  return { owner, repo, number: n, key, url: `https://github.com/${owner}/${repo}/issues/${n}` };
}

/** An explicit block option overrides the note's issue property; an empty block uses that property. */
export function issueBlockReference(src, own = null) {
  let value = own, seen = false;
  for (const line of src.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = /^\s*issue:\s*(.*?)\s*$/.exec(line);
    if (!m || seen) throw Error("A github-issue block accepts one issue: reference.");
    seen = true; value = m[1];
  }
  return issueReference(value);
}

/** Keep only the requested metadata in memory, never the issue body or comments. */
export function issueMetadata(data) {
  if (data?.pull_request) throw Error("That number belongs to a pull request. Link a GitHub issue instead.");
  if (!data || typeof data.title !== "string" || !["open","closed"].includes(data.state)) throw Error("GitHub returned an incomplete issue.");
  return { title: data.title, state: data.state,
    assignees: (Array.isArray(data.assignees) ? data.assignees : []).map(x=>x?.login).filter(x=>typeof x === "string"),
    labels: (Array.isArray(data.labels) ? data.labels : []).map(x=>typeof x === "string" ? x : x?.name).filter(x=>typeof x === "string") };
}

export async function readIssueMetadata(github, reference) {
  if (!github.tokenFor(reference.owner)) throw Error("Add your GitHub token in Settings before loading issue details.");
  return issueMetadata(await github.issue(reference));
}
