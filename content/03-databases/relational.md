```flow
{"title": "Tables that point at each other",
 "nodes": {"app": "🖥️ App@0,50", "users": "👤 users@50,10", "orders": "🧾 orders@50,90", "items": "🍕 order_items@100,90"},
 "steps": [
  {"t": "Rows and columns", "tag": "idea", "s": "A table is a spreadsheet with strict columns. Each user is a row with an `id`, `name` and `phone`.", "go": "app>users: INSERT (7, 'Riya')"},
  {"t": "Foreign key", "s": "An order stores `user_id = 7`, pointing at Riya's row instead of copying her details.", "add": "orders-users", "go": "app>orders: INSERT order 501"},
  {"t": "One order, many items", "s": "Each line of the order is a row in `order_items` that points back at order 501.", "add": "items-orders", "go": "app>items: 2 × Margherita"},
  {"t": "JOIN", "s": "One query stitches the tables back together: Riya's orders with their items.", "go": [["app>users: JOIN", "app>orders: JOIN", "app>items: JOIN"], "users>app: combined rows"]},
  {"t": "Bad data rejected", "tag": "result", "s": "An order for user 999, who doesn't exist, is refused. The database itself guards the rules.", "go": ["app>orders!: user_id 999", "orders>app!: FK violation"], "k": "Relational databases give you structured tables, relationships, constraints and SQL. They shine when your data is connected and correctness matters."}
 ]}
```

Relational databases such as PostgreSQL, MySQL, Oracle and SQL Server keep data in tables of rows and columns, link the tables with keys, and let you ask almost any question in SQL. They've been around for decades and they're still the right default for most business data.

## The model

```mermaid
erDiagram
  USERS ||--o{ ORDERS : places
  ORDERS ||--|{ ORDER_ITEMS : contains
  PRODUCTS ||--o{ ORDER_ITEMS : "appears in"
  USERS {
    bigint id PK
    string email
    string name
  }
  ORDERS {
    bigint id PK
    bigint user_id FK
    string status
    timestamp created_at
  }
  ORDER_ITEMS {
    bigint order_id FK
    bigint product_id FK
    int quantity
    decimal price
  }
  PRODUCTS {
    bigint id PK
    string name
    decimal price
  }
```

- **Table:** a set of rows with the same columns.
- **Schema:** the declared columns, types and rules. Data that breaks the rules is rejected.
- **Primary key (PK):** uniquely identifies a row.
- **Foreign key (FK):** a column that refers to a row in another table. The database can enforce that it points at something real.
- **Constraints:** `NOT NULL`, `UNIQUE`, `CHECK (quantity > 0)` and so on. The database guards integrity so every application does not have to.

> [!REAL] School records
> Students, Classes and Enrolments are three tables. Instead of copying a student's address into every class they join, you store it once and point to it with a student ID. Change the address once and it's correct everywhere.

## Normalisation

Normalisation means storing each fact **once** and referencing it elsewhere.

**Not normalised:** each order row repeats the customer's name and email. If the email changes, you must update every order, and a missed row leaves the data contradicting itself.

**Normalised:** orders store `user_id`; the email lives only in `users`.

The usual normal forms in plain words:
- **1NF:** each cell holds a single value; no repeating groups like `phone1, phone2, phone3`.
- **2NF:** every non-key column depends on the *whole* primary key, not part of it.
- **3NF:** non-key columns depend only on the key, not on other non-key columns (store `zip_code`, not `zip_code` *and* `city` derived from it, unless you accept the duplication).

> [!REAL] Your address on every form
> If your address is written on 30 different forms and you move house, you have to update 30 forms and you'll miss one. Normalisation stores it once.

### Denormalisation
Sometimes you deliberately duplicate data to avoid expensive joins on hot read paths: a `comment_count` column on posts, or the author's name copied onto each post for a feed. You trade write complexity and the risk of inconsistency for read speed. It is a legitimate optimisation, but make it a conscious choice.

> [!REAL] The order receipt
> An Amazon order stores a copy of the delivery address and price *at the time of purchase*, even though they also live in other tables. That's deliberate denormalisation: the receipt mustn't change if you edit your address later.

## Joins

Joins combine rows from several tables in one query:

```sql
SELECT u.name, o.id, o.created_at
FROM users u
JOIN orders o ON o.user_id = u.id
WHERE u.id = 42
ORDER BY o.created_at DESC
LIMIT 20;
```

Joins are what make the relational model so flexible: you can ask new questions without changing how the data is stored. They are cheap on indexed columns within one database, and **painful across shards**, which is a big reason sharding relational data is hard.

> [!REAL] Matching two lists
> A teacher with a roll-number list and a marks list combines them by roll number to make the report card. A JOIN does that matching for you.

## Strengths

- **Strong consistency and ACID transactions** across many rows and tables. See [Transactions, Isolation & ACID](#/l/03-databases/sql-and-acid).
- **Integrity enforced by the database** (constraints, foreign keys).
- **Ad-hoc queries.** New reports and features rarely need a schema redesign.
- **Mature tooling:** backups, replication, monitoring, ORMs, decades of operational knowledge.
- **Very capable on one machine.** A tuned PostgreSQL on good hardware handles tens of thousands of transactions per second and terabytes of data.

## Weaknesses

- **Horizontal write scaling is not built in.** Sharding is possible but you (or an extension or a distributed SQL product) must handle routing, cross-shard queries and transactions.
- **Rigid schema.** Changing the schema on a huge table needs care (online migration tools, backfills).
- **Object–relational mismatch.** Nested objects in code must be flattened into tables.

## When to choose relational

- Data has clear relationships and integrity matters: users, orders, payments, inventory, bookings.
- You need multi-row transactions.
- Query patterns are varied or not fully known yet.
- Data fits on one primary for the foreseeable future, or can be split by a natural key later.

> [!INTERVIEW] A good default
> "I'll start with PostgreSQL for orders and payments because we need transactions across the order, its items and the inventory reservation, and the data is clearly relational. At our estimated 2K writes per second a single primary with replicas is comfortable. If we outgrow it, we shard by customer ID since nearly all queries are per customer."

> [!REAL] Banks, airlines and HR
> Your bank balance, an IndiGo seat booking and your salary slip all need strict rules and transactions. That's why almost every bank and airline core system is relational.

### Distributed SQL
Products such as Google Spanner, CockroachDB and YugabyteDB keep SQL and ACID transactions but shard and replicate automatically, using consensus. They cost more latency per write and more money, but remove a lot of manual sharding work. Worth mentioning when an interviewer wants both relational guarantees and global scale.

## Key takeaways

- Tables, keys and constraints let the database guarantee integrity.
- Normalise by default; denormalise deliberately for hot reads.
- Joins make relational databases flexible but are hard across shards.
- Relational is the right default for transactional business data.
