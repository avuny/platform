import type { Meta, StoryObj } from "@storybook/react-vite"
import { AA_TEXT_RATIO, COLOR_ROLES, CONTRAST_PAIRS } from "@avuny/ui-tokens"
import { useBoardCopy } from "../../.storybook/locale"

// Proof story for issue #38 criterion 4: the shared Storybook board
// config from @avuny/ui-tokens (storybookGlobals, consumed by
// .storybook/preview.tsx) drives this story through the theme/locale
// toolbar globals. Every role in the merged contract renders with its
// exact labelled name; values stay host-owned in board.css (the board
// host global.css), so switching Light/Dark repaints the same roles
// from the other authored palette and EN/AR flips direction. No raw
// values here: swatches read the host CSS variables by role name.
const meta: Meta = { title: "Foundation/Ui tokens" }
export default meta
type Story = StoryObj

export const RoleBoard: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">
            {t("Theme role contract", "عقد أدوار السمة")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              `${COLOR_ROLES.length} colour roles from @avuny/ui-tokens; values are host-owned, names are the contract.`,
              `${COLOR_ROLES.length} دور لون من ‎@avuny/ui-tokens؛ القيم ملك للمضيف والأسماء هي العقد.`,
            )}
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {COLOR_ROLES.map((role) => (
            <li
              key={role}
              className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-card-foreground"
            >
              <span
                aria-hidden="true"
                className="h-10 rounded-md border border-border"
                style={{ backgroundColor: `var(--${role})` }}
              />
              <code className="text-xs" dir="ltr">
                --{role}
              </code>
            </li>
          ))}
        </ul>
      </div>
    )
  },
}

export const ContrastPairs: Story = {
  render: () => {
    const t = useBoardCopy()
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold">
            {t("AA contrast pairs", "أزواج تباين AA")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              `Every pair must clear ${AA_TEXT_RATIO}:1 in both schemes; the script proof runs in CI (check:aa), this board is the visual leg.`,
              `يجب أن يجتاز كل زوج ‎${AA_TEXT_RATIO}:1‎ في المخططين؛ إثبات النص يعمل في CI وهذه اللوحة هي الشق البصري.`,
            )}
          </p>
        </div>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {CONTRAST_PAIRS.map(([foreground, background]) => (
            <li
              key={`${foreground}-on-${background}`}
              className="flex flex-col gap-1 rounded-lg border border-border p-4"
              style={{
                backgroundColor: `var(--${background})`,
                color: `var(--${foreground})`,
              }}
            >
              <span className="text-sm font-medium">
                {t("Sample text", "نص تجريبي")}
              </span>
              <code className="text-xs" dir="ltr">
                --{foreground} / --{background}
              </code>
            </li>
          ))}
        </ul>
      </div>
    )
  },
}
