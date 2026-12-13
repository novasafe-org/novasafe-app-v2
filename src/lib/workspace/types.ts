import type { ComponentType, ReactNode } from "react";

/** Pluggable workspace: module supplies list sidebar + main detail/content panes. */
export type WorkspaceModuleSlots = {
  sidebar: ReactNode;
  main: ReactNode;
};

export type WorkspaceModuleDefinition<TOptions = unknown> = {
  id: string;
  match: (pathname: string) => boolean;
  /** Optional per-route options (e.g. vault item filter) resolved before render. */
  resolveOptions?: (pathname: string) => TOptions | undefined;
  Component: ComponentType<TOptions extends undefined ? object : TOptions>;
};

export type WorkspaceModuleRenderFn<TOptions = unknown> = (
  options: TOptions | undefined,
) => WorkspaceModuleSlots;