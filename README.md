# staet

**/steɪt/** — pronounced _state_.

[![npm version](https://img.shields.io/npm/v/@staet/react.svg?style=flat&color=blue)](https://www.npmjs.com/package/@staet/react)
[![npm downloads](https://img.shields.io/npm/dm/@staet/react.svg?style=flat&color=blue)](https://www.npmjs.com/package/@staet/react)
[![License](https://img.shields.io/github/license/nabilghulam/staet?style=flat&color=blue)](LICENSE)

Lightweight, reactive state management for React and TypeScript.

Read state like plain objects, update it with mutable drafts, and re-render only when the properties you use change.

Start with a single store. Compose it with other stores, scope it to a component tree, or extend it with plugins as your application grows.

**[Getting started](#getting-started) · [API reference](docs/packages/staet.md) · [Packages](#packages) · [Benchmarks](docs/packages/staet.md#benchmarks)**

```tsx
import { staet } from "@staet/react";

const counter = staet(() => ({ count: 0 }));

function Counter() {
  const count = counter.count.use();

  return <button onClick={() => counter.count.set(count + 1)}>Count: {count}</button>;
}
```

No providers, reducers, or selectors required.

## Installation

```bash
npm install @staet/react
```

<details>
<summary>Other package managers</summary>

```bash
pnpm add @staet/react
```

```bash
yarn add @staet/react
```

```bash
bun add @staet/react
```

</details>

`staet` requires React 19 and ships as standard ESM with TypeScript declarations.

Not using React? See [Usage without React](#usage-without-react).

## Getting started

### Create a store

A store is an object containing your state and actions. Pass a function to `staet` and return whatever your application needs.

```ts
import { staet } from "@staet/react";

const userStore = staet(({ set }) => ({
  name: "Ada",
  preferences: {
    theme: "dark",
    fontSize: 16,
  },

  toggleTheme: () =>
    set((draft) => {
      const prefs = draft.preferences;
      prefs.theme = prefs.theme === "dark" ? "light" : "dark";
    }),
}));
```

TypeScript infers your state and actions directly from the store.

### Use it in a component

Call `.use()` on the property you want to read.

```tsx
function ThemeToggle() {
  const theme = userStore.preferences.theme.use();

  return <button onClick={userStore.toggleTheme}>Current theme: {theme}</button>;
}
```

Changing the user's name or font size won't cause `ThemeToggle` to re-render.

### Update state

Update individual properties directly.

```ts
userStore.name.set("Grace");

userStore.preferences.fontSize.set(18);
```

Or update multiple properties together using a draft.

```ts
userStore.set((draft) => {
  draft.name = "Grace";
  draft.preferences.theme = "light";
  draft.preferences.fontSize = 18;
});
```

Write updates as if state were mutable. `staet` produces an immutable result, preserving references to unchanged parts of the state.

## A closer look

### One API at every level

Every state property exposes an **accessor** with a consistent set of methods.

| Method         | Description                      |
| :------------- | :------------------------------- |
| `.use()`       | Read a value reactively in React |
| `.get()`       | Read the current value           |
| `.set()`       | Update the value                 |
| `.subscribe()` | Listen for changes               |

Accessors are created lazily, so you can work with deeply nested state without defining separate selectors or setters.

```ts
const theme = userStore.preferences.theme;

theme.get(); // "dark"
theme.set("light");
theme.get(); // "light"
```

The same API works on an entire branch of state.

```ts
userStore.preferences.set((draft) => {
  draft.theme = "dark";
  draft.fontSize += 2;
});
```

Plain objects expose nested accessors. Arrays, `Map`, `Set`, `Date`, and `RegExp` are treated as individual values.

### Automatic property tracking

You don't need to subscribe to each property individually.

Read an object with `.use()` and access its properties as you normally would.

```tsx
function ThemeBadge() {
  const preferences = userStore.preferences.use();

  return <span>{preferences.theme}</span>;
}
```

`staet` tracks the properties read during rendering.

```ts
userStore.preferences.fontSize.set(20); // No re-render
userStore.preferences.theme.set("light"); // Re-renders
```

Prefer explicit selectors? Those work too.

```tsx
function ThemeBadge() {
  const theme = userStore.use((state) => state.preferences.theme);

  return <span>{theme}</span>;
}
```

### Updating nested state

Draft updates work at any depth. There's no need to manually copy each level of a nested object.

```ts
const taskStore = staet(() => ({
  project: {
    tasks: [
      { id: 1, title: "Write documentation", done: false },
      { id: 2, title: "Publish release", done: false },
    ],
  },
}));

taskStore.project.tasks.set((draft) => {
  draft[0].done = true;
  draft.push({ id: 3, title: "Celebrate", done: false });
});
```

Drafts support plain objects, arrays, `Map`, and `Set`, powered by [`@staet/mutative`](docs/packages/mutative.md).

### Reading and subscribing outside React

Stores aren't tied to components. Read, update, and subscribe to state anywhere in your application.

```ts
const unsubscribe = userStore.preferences.theme.subscribe((theme) => {
  document.documentElement.dataset.theme = theme;
});

userStore.preferences.theme.set("light");

unsubscribe();
```

You can also subscribe to a selected part of the store.

```ts
const unsubscribe = userStore.subscribe(
  (state) => state.preferences.fontSize,
  (next, prev) => {
    console.log(`Font size changed from ${prev} to ${next}`);
  },
  { fireImmediately: true },
);
```

### Batching updates

Group multiple updates into a single notification flush, even across different stores.

```ts
import { batch } from "@staet/react";

batch(() => {
  userStore.name.set("Grace");
  userStore.preferences.theme.set("light");
  userStore.preferences.fontSize.set(18);
});
```

## Composing state

### Combining stores

Already have a store? Use it inside another one.

```ts
const authStore = staet(() => ({
  user: null as string | null,
}));

const appStore = staet(() => ({
  auth: authStore,
  sidebarOpen: true,
}));
```

The nested store is called a **substore**. Both stores stay in sync.

```ts
appStore.auth.user.set("Ada");

authStore.user.get(); // "Ada"
```

Use the same accessor API regardless of how your stores are composed.

```tsx
function Welcome() {
  const user = appStore.auth.user.use();

  return <h1>Hello, {user ?? "Guest"}</h1>;
}
```

### Deriving state

Use `derive` to compute a read-only value from one or more stores.

```ts
import { derive } from "@staet/react/derive";

const cartStore = staet(() => ({
  subtotal: 100,
}));

const checkoutStore = staet(() => ({
  taxRate: 0.2,
}));

const total = derive((get) => {
  const { subtotal } = get(cartStore);
  const { taxRate } = get(checkoutStore);

  return subtotal * (1 + taxRate);
});
```

Read the result just like any other reactive value.

```tsx
function CartTotal() {
  const amount = total.use();

  return <strong>${amount.toFixed(2)}</strong>;
}
```

Derived stores are lazy and notify subscribers only when their computed result changes.

### Watching state

Use `watch` to run a side effect whenever the state it reads changes.

```ts
import { watch } from "@staet/react/watch";

const stop = watch((get) => {
  const { theme } = get(userStore).preferences;

  document.documentElement.dataset.theme = theme;
});
```

Dependencies are tracked automatically, even across multiple stores.

Return a cleanup function to release resources before the watcher runs again or stops.

```ts
const stop = watch((get) => {
  const user = get(authStore).user;

  if (!user) return;

  const connection = connect(user);

  return () => connection.close();
});
```

Stop watching when you're done.

```ts
stop();
```

### Creating stores on demand

Use a **store family** when you need an independent store for each tab, document, or resource.

```ts
import { storeFamily } from "@staet/react/family";

const documents = storeFamily((id: string) =>
  staet(() => ({
    id,
    text: "",
    dirty: false,
  })),
);
```

Each key resolves to its own store.

```ts
documents("a").text.set("Hello");
documents("b").text.set("World");

documents("a").text.get(); // "Hello"
documents("b").text.get(); // "World"
```

Remove individual stores or clear the entire family to release their resources.

```ts
documents.remove("a");
documents.clear();
```

For larger collections, set `maxSize` to automatically evict the least recently used stores.

## Working with React

### Scoping state to a component tree

Stores are shared by default. When you need independent instances, enable `provider` and render the store's `<Provider>`.

```ts
const editorStore = staet(
  () => ({
    text: "",
  }),
  { provider: true },
);
```

Use `.useStore()` to access the nearest scoped instance.

```tsx
function Editor() {
  const store = editorStore.useStore();
  const text = store.text.use();

  return <textarea value={text} onChange={(event) => store.text.set(event.target.value)} />;
}
```

Each provider creates an independent store.

```tsx
function App() {
  return (
    <>
      <editorStore.Provider initialValue={{ text: "First document" }}>
        <Editor />
      </editorStore.Provider>

      <editorStore.Provider initialValue={{ text: "Second document" }}>
        <Editor />
      </editorStore.Provider>
    </>
  );
}
```

Editing one document won't affect the other.

Outside a provider, `.useStore()` falls back to the root store.

[Learn more about scoped providers, initialization, and scope keys →](docs/packages/staet.md#scoped-provider-scopekey-and-storeusestore)

### Keeping non-reactive values

Not everything belongs in reactive state.

Use a **sidecar ref** for DOM elements, timers, connections, or other mutable values that shouldn't trigger updates.

```ts
const searchStore = staet(({ ref }) => ({
  query: "",
  input: ref<HTMLInputElement | null>(null),
}));
```

Sidecar refs expose a familiar `.current` property.

```tsx
function Search() {
  const query = searchStore.query.use();

  return (
    <>
      <input
        ref={searchStore.input}
        value={query}
        onChange={(event) => searchStore.query.set(event.target.value)}
      />

      <button onClick={() => searchStore.input.current?.focus()}>Focus</button>
    </>
  );
}
```

Sidecar refs live outside reactive state. Changing them doesn't trigger re-renders, notify subscribers, or include their values in persisted state.

### Managing the store lifecycle

Use `onMount` to set up subscriptions, timers, and other resources alongside your state.

```ts
const clockStore = staet(({ set, onMount }) => {
  onMount(() => {
    const timer = setInterval(() => {
      set({ now: Date.now() });
    }, 1000);

    return () => clearInterval(timer);
  });

  return { now: Date.now() };
});
```

Scoped providers manage mounting and cleanup automatically. For standalone stores, manage the lifecycle explicitly.

```ts
const unmount = clockStore.mount();

unmount(); // Run cleanup
```

Mounting is reversible. A store can be mounted again after cleanup, including during React Strict Mode's development checks.

Use `onDestroy` for permanent cleanup that should run only when the store is destroyed.

```ts
clockStore.reset(); // Restore initial state
clockStore.destroy(); // Permanently release the store
```

## Plugins

Add capabilities to individual stores without including them in every application.

### Persistence

Save state between sessions with [`@staet/persist`](docs/packages/persist.md).

```bash
npm install @staet/persist
```

```ts
import { persist } from "@staet/persist";

const settingsStore = staet(
  () => ({
    theme: "dark",
    fontSize: 16,
  }),
  {
    plugins: [
      persist({
        name: "settings",
        crossTab: true,
      }),
    ],
  },
);
```

State is persisted to local storage by default. Enable cross-tab synchronization, validate stored data, migrate between versions, or connect your own storage adapter.

[Explore persistence →](docs/packages/persist.md)

### Undo and redo

Add snapshot-based history with [`@staet/history`](docs/packages/history.md).

```bash
npm install @staet/history
```

```ts
import { history } from "@staet/history";

const editorStore = staet(() => ({ text: "" }), {
  plugins: [history({ limit: 100 })],
});

editorStore.text.set("Hello");
editorStore.text.set("Hello, world!");

editorStore.history?.undo();
editorStore.text.get(); // "Hello"

editorStore.history?.redo();
editorStore.text.get(); // "Hello, world!"
```

Choose which properties to track, limit the number of snapshots, or pause history recording temporarily.

[Explore history →](docs/packages/history.md)

### Redux DevTools

Inspect state changes and travel through previous updates with [`@staet/devtools`](docs/packages/devtools.md).

```bash
npm install @staet/devtools
```

```ts
import { devtools } from "@staet/devtools";

const counterStore = staet(
  ({ set }) => ({
    count: 0,

    increment: () =>
      set((draft) => {
        draft.count += 1;
      }, "counter/increment"),
  }),
  {
    plugins: [devtools({ name: "Counter" })],
  },
);
```

The plugin connects to the Redux DevTools browser extension when available.

[Explore DevTools →](docs/packages/devtools.md)

### Writing your own plugins

Use `definePlugin` to build reusable extensions that hook into the store's lifecycle and update pipeline.

```ts
import { definePlugin } from "@staet/react";

const logger = <T extends object>() =>
  definePlugin<T, { logCount: () => number }>({
    name: "logger",

    setup(ctx) {
      let count = 0;

      ctx.onAfterSet((next, prev, action) => {
        count++;
        console.log(action ?? "update", { prev, next });
      });

      return {
        logCount: () => count,
      };
    },
  });
```

[Learn more about the plugin API →](docs/packages/core.md#plugins-defineplugin)

## Usage without React

The underlying store engine is available separately as [`@staet/core`](docs/packages/core.md).

```bash
npm install @staet/core
```

```ts
import { createStore } from "@staet/core";

const counter = createStore(({ set }) => ({
  count: 0,

  increment: () =>
    set((draft) => {
      draft.count += 1;
    }),
}));

const unsubscribe = counter.count.subscribe((count) => {
  console.log(count);
});

counter.increment(); // 1
counter.increment(); // 2

unsubscribe();
```

Use the same stores, accessors, draft updates, subscriptions, lifecycle hooks, and plugins without a React dependency.

## Packages

`staet` is built from a collection of small, independently usable packages.

Most applications only need `staet`.

### Main packages

| Package                                | Description                         |
| :------------------------------------- | :---------------------------------- |
| [`staet`](docs/packages/staet.md)      | Reactive state management for React |
| [`@staet/core`](docs/packages/core.md) | Framework-independent store engine  |

### Helpers

Available as individual imports from `staet`. No additional installation required.

| Import                                                                      | Description                                    |
| :-------------------------------------------------------------------------- | :--------------------------------------------- |
| [`staet/derive`](docs/packages/staet.md#subpath-helpers-no-plugin-required) | Derive reactive values from one or more stores |
| [`staet/watch`](docs/packages/staet.md#subpath-helpers-no-plugin-required)  | Run automatically tracked side effects         |
| [`staet/family`](docs/packages/staet.md#subpath-helpers-no-plugin-required) | Create and manage keyed store instances        |

### Plugins

| Package                                        | Description                                              |
| :--------------------------------------------- | :------------------------------------------------------- |
| [`@staet/persist`](docs/packages/persist.md)   | Persistence, migrations, validation, and synchronization |
| [`@staet/history`](docs/packages/history.md)   | Snapshot-based undo and redo                             |
| [`@staet/devtools`](docs/packages/devtools.md) | Redux DevTools integration                               |

### Primitives

| Package                                        | Description                                   |
| :--------------------------------------------- | :-------------------------------------------- |
| [`@staet/mutative`](docs/packages/mutative.md) | Copy-on-write immutable updates               |
| [`@staet/proxy`](docs/packages/proxy.md)       | Property-access tracking and change detection |
| [`@staet/tracked`](docs/packages/tracked.md)   | Automatically tracked React subscriptions     |

Only `staet` and `@staet/tracked` require React. All other packages can be used independently of React.

## Documentation

- [API reference](docs/packages/staet.md) — configuration, methods, and examples
- [Core API](docs/packages/core.md) — framework-independent stores and plugins
- [Benchmarks](docs/packages/staet.md#benchmarks) — bundle sizes and runtime performance
- [Glossary](GLOSSARY.md) — concepts and terminology
- [Architecture](docs/adr/) — architectural decisions and design rationale

### AI coding agents

Install the `staet` skill to give your coding agent access to usage patterns and API references.

```bash
npx skills add https://github.com/nabilghulam/staet
```

[View the skill →](skills/staet/SKILL.md)

## License

[MIT](LICENSE) © 2026 [Nabil Ghulam](https://github.com/nabilghulam)
