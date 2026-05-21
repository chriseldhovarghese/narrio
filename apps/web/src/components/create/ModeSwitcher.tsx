export type CreateMode = "generate" | "import";

interface ModeSwitcherProps {
  mode: CreateMode;
  onChange: (mode: CreateMode) => void;
}

export function ModeSwitcher({ mode, onChange }: ModeSwitcherProps) {
  return (
    <div className="mode-switcher" role="tablist" aria-label="Create mode">
      <button
        role="tab"
        type="button"
        aria-selected={mode === "generate"}
        className={mode === "generate" ? "mode-tab mode-tab--active" : "mode-tab"}
        onClick={() => onChange("generate")}
      >
        Generate with AI
      </button>
      <button
        role="tab"
        type="button"
        aria-selected={mode === "import"}
        className={mode === "import" ? "mode-tab mode-tab--active" : "mode-tab"}
        onClick={() => onChange("import")}
      >
        Import a file
      </button>
    </div>
  );
}
