```flow
{"title": "Repositories in one place, issues in another",
 "nodes": {"dev": "👩‍💻 Developer@0,50", "fe": "🚪 Front end@33,50", "r1": "📁 Repo copy 1@75,0", "r2": "📁 Repo copy 2@100,50", "r3": "📁 Repo copy 3@75,100", "db": "🗄️ Metadata DB@33,100"},
 "steps": [
  {"t": "git push", "s": "A push is written to three copies of the repository on different file servers.", "go": ["dev>fe: git push", ["fe>r1", "fe>r2", "fe>r3"]]},
  {"t": "Majority wins", "tag": "idea", "s": "Once a majority confirm, the push succeeds. A slow third copy catches up later.", "go": [["r1>fe: ok", "r2>fe: ok"]]},
  {"t": "Issues and PRs", "s": "Issues, pull requests and users are rows in a relational database, sharded and indexed. Different data, different store.", "go": "fe>db: PR #42 opened"},
  {"t": "One copy fails", "tag": "result", "s": "If a file server dies, reads and writes go to the other copies and a new replica is rebuilt.", "down": "r2", "go": [["fe>r1: read", "fe>r3: read"]], "k": "Git data on replicated file servers; metadata in a database. Each store fits its data."}
 ]}
```

**In one line:** repositories are spread across many storage servers, each replicated to several machines with a consensus-style write protocol; metadata such as issues and pull requests lives in sharded relational databases; and heavy work (CI, search indexing, notifications) runs asynchronously in job queues.

> [!REAL] A library with two kinds of records
> The books themselves (Git repositories) are stored on many shelves with copies. The catalogue cards (issues, pull requests, users) live in a separate, carefully indexed register.

## Two very different kinds of data

| Data | Nature | Where |
|---|---|---|
| **Git repositories** | Files and history; append-mostly; large | Distributed Git storage servers |
| **Metadata** (users, issues, PRs, comments, permissions) | Relational, transactional | Sharded MySQL-style clusters |
| **Derived data** (code search, notifications, feeds) | Rebuildable | Search indexes, caches, queues |

```mermaid
flowchart LR
  U[git push / web UI / API] --> FE[Frontends + Git proxies]
  FE --> RT[Routing: repo → storage replicas]
  RT --> R1[(Git replica 1)] & R2[(Git replica 2)] & R3[(Git replica 3)]
  FE --> DB[(Sharded relational DBs<br/>issues, PRs, users)]
  FE --> Q[[Job queues]]
  Q --> CI[CI / Actions runners]
  Q --> IDX[Code search indexing]
  Q --> NT[Notifications, webhooks]
```

## The ideas that make it work

1. **Repository-level sharding.** Each repository lives on a small set of storage servers; a routing layer knows which. Adding servers adds capacity.
2. **Replicated Git writes.** A push is applied to several replicas and committed only when a majority agree (comparing the resulting ref states), so a server failure doesn't lose pushes and reads can go to any healthy replica.
3. **Forks share objects.** Forks of the same repository share an object store (a "network"), so millions of forks don't mean millions of full copies.
4. **Sharded metadata.** Relational databases are partitioned (by repository/organisation or functional area), with replicas for reads and tooling for online schema changes.
5. **Asynchronous everything heavy.** CI runs, webhook deliveries, search indexing, notification fan-out and repository maintenance (garbage collection, repacking) run through queues on separate fleets.
6. **Caching.** Rendered files, diffs, and expensive API responses are cached; ETags and conditional requests reduce API load.
7. **Rate limits and fairness.** API rate limits per user/token and per-repository protections stop one busy client or repo from hurting others.

## What to say in an interview

> "Git data is sharded by repository across storage nodes, with each repo replicated to three servers and writes committed by majority agreement; forks share object storage. Issues and PRs live in sharded relational databases. CI, webhooks, search and notifications run asynchronously from queues, and caching plus API rate limits protect the hot paths."
