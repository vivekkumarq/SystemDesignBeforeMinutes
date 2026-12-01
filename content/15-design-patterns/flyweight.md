```flow
{"title": "100,000 trees, 5 models",
 "metrics": ["Memory"],
 "nodes": {"forest": "🌲 100,000 tree objects@0,50", "oak": "🌳 Oak model (shared)@75,8", "pine": "🌲 Pine model (shared)@75,92"},
 "steps": [
  {"t": "Naive", "tag": "problem", "s": "If every tree object carried its own mesh and texture, memory would explode.", "add": "forest", "m": {"Memory": "!~10 GB"}},
  {"t": "Split the state", "tag": "idea", "s": "Intrinsic state (mesh, texture) is the same for every oak. Extrinsic state (position, size) differs per tree.", "add": "oak pine"},
  {"t": "Share", "s": "Each tree stores its position plus a reference to a shared model.", "go": [["forest>oak: 60,000 refs", "forest>pine: 40,000 refs"]], "m": {"Memory": "+~50 MB"}},
  {"t": "Where it's used", "tag": "result", "s": "Game objects, characters in a text editor, map tiles: anything with huge numbers of near-identical items.", "k": "Flyweight shares the heavy common part and keeps only the small unique part per object."}
 ]}
```

Flyweight lets you handle huge numbers of similar objects cheaply. The parts that are identical are stored once and shared, instead of being copied into every object.

**Family:** structural.

## The problem

A map app renders 1,000,000 trees. Each tree object stores its position plus its type data: species name, colour, a 200 KB texture and a 3D mesh. A million copies of the texture and mesh would need hundreds of gigabytes, while there are only 20 tree species.

> [!REAL] Trees in a video game forest
> A game forest has 100,000 trees, but only 5 tree models. Each tree stores only its position (extrinsic), sharing the heavy model and texture (intrinsic).

## Intrinsic vs extrinsic state

- **Intrinsic state:** shared, identical across many objects, and **immutable** (species name, texture, mesh). Stored once, in the flyweight.
- **Extrinsic state:** unique per use (x, y position, size, age). Stored by the client or passed in when needed.

```mermaid
classDiagram
  class TreeType { -name -color -texture -mesh +draw(canvas, x, y) }
  class TreeTypeFactory { -cache Map +get(name, color, texture) TreeType }
  class Tree { -x -y -type TreeType +draw(canvas) }
  class Forest { -trees List~Tree~ +plant(x, y, name, color, texture) }
  Forest o--> "*" Tree
  Tree --> TreeType : shared flyweight
  TreeTypeFactory --> TreeType : caches
```

## Java example

```java
// Flyweight: immutable, shared
record TreeType(String name, String color, byte[] texture) {
    void draw(Canvas c, int x, int y) { /* draw using shared texture at (x, y) */ }
}

// Factory guarantees sharing
final class TreeTypeFactory {
    private static final Map<String, TreeType> CACHE = new ConcurrentHashMap<>();
    static TreeType get(String name, String color, byte[] texture) {
        return CACHE.computeIfAbsent(name + "|" + color, k -> new TreeType(name, color, texture));
    }
}

// Context object: tiny, holds extrinsic state + reference to the flyweight
record Tree(int x, int y, TreeType type) {
    void draw(Canvas c) { type.draw(c, x, y); }
}

class Forest {
    private final List<Tree> trees = new ArrayList<>();
    void plant(int x, int y, String name, String color, byte[] texture) {
        trees.add(new Tree(x, y, TreeTypeFactory.get(name, color, texture)));
    }
}
```

Memory now ≈ 20 shared `TreeType`s + 1,000,000 small `Tree` records (two ints and a reference each), down from gigabytes to tens of megabytes.

## Rules for flyweights

- **Flyweights must be immutable**: they're shared, so changing one would change every user.
- **Use a factory/cache** so identical intrinsic states map to one instance.
- Worth it only when there are **many** objects and the shared part is **large** relative to the unique part. Otherwise it's needless complexity.
- Thread safety: shared immutable objects are naturally thread-safe; make the factory's cache concurrent.

## Where you've seen it

- **`Integer.valueOf(n)`** caches values from −128 to 127; `Boolean.valueOf`, `Character.valueOf` similarly reuse instances.
- **String interning / the string pool**: identical string literals share one object.
- **Text editors:** glyph objects for each character/font combination are shared; the document stores positions.
- **Game engines:** particle systems, tiles, sprites.
- **Database/connection pools** share a different kind of resource but follow a similar "don't create a new one for each use" spirit (they're object pools, not flyweights strictly, since pooled objects are reused one at a time, not shared simultaneously).

## Flyweight vs similar ideas

| | Flyweight | Object pool | Singleton | Caching |
|---|---|---|---|---|
| Shared simultaneously? | Yes, by many | No, one borrower at a time | Yes, one instance only | Yes |
| State | Immutable intrinsic | Mutable, reset on return | Any | Any |
| Purpose | Save memory across many similar objects | Avoid costly creation | One instance | Avoid recomputation |

> [!INTERVIEW] Name intrinsic vs extrinsic
> "In a document editor with millions of characters, each character's font, size and glyph are intrinsic and shared through a flyweight factory; position and the character's index in the text are extrinsic and stored per occurrence."

## Key takeaways

- Flyweight shares immutable intrinsic state across many objects; extrinsic state stays outside.
- A factory ensures one flyweight per distinct intrinsic state.
- Big memory savings when objects are numerous and the shared part is large.
- `Integer.valueOf` caching and string interning are everyday examples.
