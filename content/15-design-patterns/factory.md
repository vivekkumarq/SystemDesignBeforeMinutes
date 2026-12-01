```flow
{"title": "Ask for 'upi', get the right object",
 "nodes": {"c": "🛒 Checkout@0,50", "f": "🏭 PaymentFactory@45,50", "card": "💳 CardPayment@100,8", "upi": "📲 UpiPayment@100,50", "cod": "💵 CashOnDelivery@100,92"},
 "steps": [
  {"t": "Ask by name", "s": "Checkout only knows the customer chose 'upi'. It asks the factory.", "go": ["c>f: create('upi')", "f>upi: new UpiPayment()", "upi>c: Payment"]},
  {"t": "Same interface", "tag": "idea", "s": "Whatever comes back is a `Payment`. Checkout just calls `pay()`.", "go": "c>upi: pay(₹450)"},
  {"t": "Another choice", "s": "Card works the same way; checkout code doesn't change.", "go": ["c>f: create('card')", "f>card: new CardPayment()"]},
  {"t": "Add a type", "tag": "result", "s": "Cash on delivery is a new class plus one line in the factory. Callers are untouched.", "add": "cod f-cod", "k": "A factory centralises 'which class?' so the rest of the code depends only on the interface."}
 ]}
```

**Intent:** separate **creating** objects from **using** them, so calling code doesn't hard-code concrete classes.

**Family:** creational. There are three related variations, from simplest to most flexible.

## The problem

```java
Notification n;
if (channel.equals("EMAIL")) n = new EmailNotification(smtp);
else if (channel.equals("SMS")) n = new SmsNotification(smsClient);
else if (channel.equals("PUSH")) n = new PushNotification(fcm);
```

This `if/else` gets copied wherever notifications are created, and every new channel means editing all of them.

> [!REAL] Ordering a pizza
> You ask for "a large Margherita"; you don't go into the kitchen and assemble it. A factory gives you the right object without you knowing which class it is or how it's made.

## 1. Simple Factory

One class (or static method) holds the creation logic.

```java
interface Notification { void send(String to, String msg); }

class NotificationFactory {
    private final Map<String, Supplier<Notification>> creators = Map.of(
        "EMAIL", EmailNotification::new,
        "SMS",   SmsNotification::new,
        "PUSH",  PushNotification::new
    );
    Notification create(String channel) {
        Supplier<Notification> s = creators.get(channel);
        if (s == null) throw new IllegalArgumentException("Unknown channel " + channel);
        return s.get();
    }
}
```

- **Pros:** creation in one place; callers depend only on `Notification`.
- **Cons:** adding a type still edits the factory (a registry map like above keeps that edit tiny). Not one of the original GoF patterns, but the most used in practice.

## 2. Factory Method

A base class defines a **method that subclasses override** to decide which object to create. The base class uses the product without knowing its concrete type.

```mermaid
classDiagram
  class Logistics {
    <<abstract>>
    +planDelivery()
    #createTransport() Transport
  }
  class RoadLogistics { #createTransport() Transport }
  class SeaLogistics { #createTransport() Transport }
  class Transport { <<interface>> +deliver() }
  class Truck
  class Ship
  Logistics <|-- RoadLogistics
  Logistics <|-- SeaLogistics
  Transport <|.. Truck
  Transport <|.. Ship
  RoadLogistics ..> Truck : creates
  SeaLogistics ..> Ship : creates
```

```java
abstract class Logistics {
    void planDelivery(Order o) {
        Transport t = createTransport();       // the factory method
        t.deliver(o);
    }
    protected abstract Transport createTransport();
}
class RoadLogistics extends Logistics { protected Transport createTransport() { return new Truck(); } }
class SeaLogistics  extends Logistics { protected Transport createTransport() { return new Ship(); } }
```

- **Pros:** open/closed: new product = new subclass; the base algorithm is reused.
- **Cons:** a parallel class hierarchy for creators.
- **Seen in:** `Iterable.iterator()` (each collection decides its iterator), `Calendar.getInstance()` variations.

## 3. Abstract Factory

A factory interface that creates a **family of related objects** that must be used together.

```java
interface UiFactory {                 // one family per platform
    Button createButton();
    Checkbox createCheckbox();
}
class DarkThemeFactory implements UiFactory {
    public Button createButton()     { return new DarkButton(); }
    public Checkbox createCheckbox() { return new DarkCheckbox(); }
}
class LightThemeFactory implements UiFactory {
    public Button createButton()     { return new LightButton(); }
    public Checkbox createCheckbox() { return new LightCheckbox(); }
}

class SettingsScreen {
    SettingsScreen(UiFactory ui) {    // whole screen stays consistent
        ui.createButton(); ui.createCheckbox();
    }
}
```

Another real example: a `PaymentProviderFactory` that creates the matching `Authoriser`, `RefundClient` and `WebhookVerifier` for Stripe vs Razorpay, so you never mix one provider's client with another's verifier.

- **Pros:** guarantees consistent families; swap the whole family in one place.
- **Cons:** adding a **new kind** of product (e.g. `Slider`) changes every factory.

> [!REAL] Furniture sets
> An IKEA "modern" range gives you a matching chair, table and sofa. An abstract factory creates a whole family of objects that belong together, such as all light-theme or all dark-theme UI widgets.

## Comparison

| | Simple Factory | Factory Method | Abstract Factory |
|---|---|---|---|
| Creates | One product, chosen by a parameter | One product, chosen by subclass | A family of related products |
| Mechanism | Conditional / registry | Inheritance (override) | Composition (inject a factory) |
| Add a new product type | Edit factory (or register) | New subclass | New factory class |
| Use when | Centralising `new` logic | A base algorithm needs a varying product | Products must match each other |

## In real Java code

- `List.of(...)`, `Optional.of(...)`, `Path.of(...)`: static factory methods with descriptive names, hiding the implementation class.
- Spring's `BeanFactory`/`FactoryBean` and `@Bean` methods are factories managed by the container.
- `DocumentBuilderFactory` (XML) is an abstract factory selecting an implementation.

> [!INTERVIEW] Pick the simplest one that fits
> "Notification channels are chosen at runtime from user preferences, so a small factory with a registry map is enough. I'd only reach for an abstract factory if each channel needed several matching collaborators, like a sender plus a template renderer plus a delivery tracker."

## Key takeaways

- Factories decouple creation from use, so callers depend on interfaces.
- Simple factory: one place with the `new` logic. Factory method: subclasses decide. Abstract factory: families of matching objects.
- Static factory methods (`of`, `from`, `valueOf`) are the everyday Java form.
