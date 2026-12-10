import {
  cloneElement,
  isValidElement,
  type ReactNode,
} from "react";

const isHookError = (error: unknown) => {
  return (
    error instanceof Error &&
    /Invalid hook call|resolveDispatcher|dispatcher is null|Cannot read properties of null|null is not an object/.test(
      error.message,
    )
  );
};

const withKey = (node: ReactNode, key: string | null) => {
  if (key == null || !isValidElement(node) || node.key === key) {
    return node;
  }

  return cloneElement(node, { key });
};

// Client tests render a server page after its async children have resolved.
// Bun's JSX transform does not key static children, so re-assembling the tree
// gives them the positional keys the Next compiler would have added.
const materializeServer = async (node: ReactNode): Promise<ReactNode> => {
  if (
    node == null ||
    typeof node === "boolean" ||
    typeof node === "string" ||
    typeof node === "number" ||
    typeof node === "function"
  ) {
    return node;
  }

  if (Array.isArray(node)) {
    const children: ReactNode[] = [];

    for (let index = 0; index < node.length; index += 1) {
      const next = await materializeServer(node[index]);
      const key = isValidElement(next) ? (next.key ?? `.${index}`) : null;
      children.push(withKey(next, key));
    }

    return children;
  }

  if (
    typeof node === "object" &&
    node !== null &&
    "then" in node &&
    typeof node.then === "function"
  ) {
    return materializeServer(await node);
  }

  if (!isValidElement(node)) {
    return node;
  }

  const props = node.props as { children?: ReactNode };
  const type = node.type;

  if (typeof type === "function") {
    let rendered: ReactNode;
    const reportError = console.error;
    console.error = (...args: unknown[]) => {
      const message = args.map(String).join(" ");

      if (message.includes("Invalid hook call")) {
        return;
      }

      reportError(...args);
    };

    try {
      rendered = (type as (props: unknown) => ReactNode)(props);
    } catch (error) {
      if (!isHookError(error)) {
        throw error;
      }

      return cloneElement(
        node,
        undefined,
        await materializeServer(props.children),
      );
    } finally {
      console.error = reportError;
    }

    if (
      rendered &&
      typeof rendered === "object" &&
      "then" in rendered &&
      typeof rendered.then === "function"
    ) {
      rendered = await rendered;
    }

    return materializeServer(rendered);
  }

  return cloneElement(node, undefined, await materializeServer(props.children));
};

export { materializeServer };
