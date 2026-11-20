"use client";

import { useControllableState } from "@radix-ui/react-use-controllable-state";
import { Badge } from "#/components/ui/badge.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import { cn } from "#/lib/utils.ts";
import type { LucideIcon } from "lucide-react";
import { BrainIcon, ChevronDownIcon, DotIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { createContext, memo, useContext, useMemo } from "react";

interface ChainOfThoughtContextValue {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
}

const ChainOfThoughtContext = createContext<ChainOfThoughtContextValue | null>(
  null
);

const useChainOfThought = () => {
  const context = useContext(ChainOfThoughtContext);
  if (!context) {
    throw new Error(
      "ChainOfThought components must be used within ChainOfThought"
    );
  }
  return context;
};

export type ChainOfThoughtProps = ComponentProps<"div"> & {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export const ChainOfThought = memo(
  ({
    className,
    open,
    defaultOpen = false,
    onOpenChange,
    children,
    ...props
  }: ChainOfThoughtProps) => {
    const [isOpen, setIsOpen] = useControllableState({
      defaultProp: defaultOpen,
      onChange: onOpenChange,
      prop: open,
    });

    const chainOfThoughtContext = useMemo(
      () => ({ isOpen, setIsOpen }),
      [isOpen, setIsOpen]
    );

    return (
      <ChainOfThoughtContext.Provider value={chainOfThoughtContext}>
        <div className={cn("not-prose w-full space-y-4", className)} {...props}>
          {children}
        </div>
      </ChainOfThoughtContext.Provider>
    );
  }
);

export type ChainOfThoughtHeaderProps = ComponentProps<
  typeof CollapsibleTrigger
> & {
  /** Replaces the default leading icon (e.g. a live loader or status check). */
  icon?: ReactNode;
};

export const ChainOfThoughtHeader = memo(
  ({ className, children, icon, ...props }: ChainOfThoughtHeaderProps) => {
    const { isOpen, setIsOpen } = useChainOfThought();

    return (
      <Collapsible onOpenChange={setIsOpen} open={isOpen}>
        <CollapsibleTrigger
          className={cn(
            "flex w-full items-center gap-2 text-muted-foreground text-sm transition-colors hover:text-foreground",
            className
          )}
          {...props}
        >
          {icon ?? <BrainIcon className="size-4" />}
          <span className="flex-1 text-left">
            {children ?? "Chain of Thought"}
          </span>
          <ChevronDownIcon
            className={cn(
              "size-4 transition-transform",
              isOpen ? "rotate-180" : "rotate-0"
            )}
          />
        </CollapsibleTrigger>
      </Collapsible>
    );
  }
);

export type ChainOfThoughtStepProps = Omit<ComponentProps<"div">, "onChange"> & {
  icon?: LucideIcon;
  /** Fully replaces the rendered icon (e.g. a live loader). */
  iconNode?: ReactNode;
  label: ReactNode;
  /**
   * One short line of the concrete result — a count, an amount, the opening of
   * a note. Rendered muted beside the label while collapsed and hidden once the
   * row opens, where the real body takes over. It never replaces the label: the
   * label says what ran, the peek says what came back.
   */
  peek?: ReactNode;
  /**
   * Content that survives collapsing: the result itself, not the plumbing.
   * A poster card or a stat is what the reader came for, so it sits below the
   * row whether or not the row is open. The disclosure holds the arguments,
   * the raw output and the trace.
   */
  aside?: ReactNode;
  description?: ReactNode;
  status?: "complete" | "active" | "pending";
  /** Omit the connector on the final step so the rail ends cleanly. */
  last?: boolean;
  /** Force a step to be inert even though it has children, or vice versa. */
  collapsible?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Softer label for steps whose label *is* the content (e.g. reasoning). */
  labelMuted?: boolean;
};

const stepStatusStyles = {
  active: "text-foreground",
  complete: "text-muted-foreground",
  pending: "text-muted-foreground/50",
};

export const ChainOfThoughtStep = memo(
  ({
    className,
    icon: Icon = DotIcon,
    iconNode,
    label,
    peek,
    aside,
    description,
    status = "complete",
    last = false,
    collapsible,
    open,
    defaultOpen = false,
    onOpenChange,
    labelMuted = false,
    children,
    ...props
  }: ChainOfThoughtStepProps) => {
    const [isOpen, setIsOpen] = useControllableState({
      defaultProp: defaultOpen,
      onChange: onOpenChange,
      prop: open
    });

    const canCollapse = collapsible ?? Boolean(children);

    return (
      <Collapsible
        className={cn(
          "relative text-sm",
          stepStatusStyles[status],
          "fade-in-0 slide-in-from-top-2 animate-in",
          className
        )}
        data-last={last}
        disabled={!canCollapse}
        onOpenChange={setIsOpen}
        open={canCollapse && isOpen}
        {...props}
      >
        <CollapsibleTrigger
          className={cn(
            // The header row is narrow: it hugs its label and peek, so a row
            // reads as a caption, not a table header. The content below it is
            // full width — a note, a poster grid or a result list is the thing
            // the reader came for and must not be squeezed to a caption's width.
            "group/step flex w-fit max-w-full items-start gap-2 text-left transition-colors outline-none",
            canCollapse && "cursor-pointer",
            labelMuted
              ? "text-muted-foreground hover:text-foreground"
              : "font-semibold text-foreground hover:text-foreground/80"
          )}
        >
          <span className="relative mt-0.5 inline-flex size-4 shrink-0 items-center justify-center">
            {iconNode ?? <Icon className="size-4" />}
          </span>
          <span className="min-w-0 shrink truncate">{label}</span>
          {peek != null && !isOpen && (
            <span className="min-w-0 shrink truncate font-normal text-muted-foreground/80 text-xs tabular-nums">
              {peek}
            </span>
          )}
          {canCollapse && (
            <ChevronDownIcon
              className={cn(
                "mt-0.5 size-4 shrink-0 text-muted-foreground/60 transition-transform",
                isOpen ? "rotate-180" : "rotate-0"
              )}
            />
          )}
        </CollapsibleTrigger>

        {/* Continuous rail bridging the gap down to the next step. */}
        {!last && (
          <div className="absolute top-6 -bottom-3 left-2 -mx-px w-px bg-border" />
        )}

        {/* Content is full width. The header above it is the only narrow part. */}
        <div className="w-full min-w-0 space-y-2 pl-6">
          {aside != null && <div className="mt-2">{aside}</div>}
          {description && (
            <div className="mt-2 text-muted-foreground text-xs">
              {description}
            </div>
          )}
          <CollapsibleContent
            className={cn(
              "mt-2 w-full space-y-2",
              "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=open]:animate-in"
            )}
          >
            {children}
          </CollapsibleContent>
        </div>
      </Collapsible>
    );
  }
);

export type ChainOfThoughtSearchResultsProps = ComponentProps<"div">;

export const ChainOfThoughtSearchResults = memo(
  ({ className, ...props }: ChainOfThoughtSearchResultsProps) => (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  )
);

export type ChainOfThoughtSearchResultProps = ComponentProps<typeof Badge>;

export const ChainOfThoughtSearchResult = memo(
  ({ className, children, ...props }: ChainOfThoughtSearchResultProps) => (
    <Badge
      className={cn("gap-1 px-2 py-0.5 font-normal text-xs", className)}
      variant="secondary"
      {...props}
    >
      {children}
    </Badge>
  )
);

export type ChainOfThoughtContentProps = ComponentProps<
  typeof CollapsibleContent
>;

export const ChainOfThoughtContent = memo(
  ({ className, children, ...props }: ChainOfThoughtContentProps) => {
    const { isOpen } = useChainOfThought();

    return (
      <Collapsible open={isOpen}>
        <CollapsibleContent
          className={cn(
            "mt-2 space-y-3",
            "data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2 text-popover-foreground outline-none data-[state=closed]:animate-out data-[state=open]:animate-in",
            className
          )}
          {...props}
        >
          {children}
        </CollapsibleContent>
      </Collapsible>
    );
  }
);

export type ChainOfThoughtImageProps = ComponentProps<"div"> & {
  caption?: string;
};

export const ChainOfThoughtImage = memo(
  ({ className, children, caption, ...props }: ChainOfThoughtImageProps) => (
    <div className={cn("mt-2 space-y-2", className)} {...props}>
      <div className="relative flex max-h-[22rem] items-center justify-center overflow-hidden rounded-lg bg-muted p-3">
        {children}
      </div>
      {caption && <p className="text-muted-foreground text-xs">{caption}</p>}
    </div>
  )
);

ChainOfThought.displayName = "ChainOfThought";
ChainOfThoughtHeader.displayName = "ChainOfThoughtHeader";
ChainOfThoughtStep.displayName = "ChainOfThoughtStep";
ChainOfThoughtSearchResults.displayName = "ChainOfThoughtSearchResults";
ChainOfThoughtSearchResult.displayName = "ChainOfThoughtSearchResult";
ChainOfThoughtContent.displayName = "ChainOfThoughtContent";
ChainOfThoughtImage.displayName = "ChainOfThoughtImage";
