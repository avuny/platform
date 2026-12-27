import { createContext, useContext } from "react"

export type BoardLocale = "en" | "ar"

export const BoardLocaleContext = createContext<BoardLocale>("en")

/** Story copy in both board locales; exact labelled values, no i18n runtime. */
export function useBoardCopy() {
  const locale = useContext(BoardLocaleContext)
  return (en: string, ar: string) => (locale === "ar" ? ar : en)
}

export function useBoardLocale(): BoardLocale {
  return useContext(BoardLocaleContext)
}
