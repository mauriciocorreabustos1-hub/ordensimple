"use client"

import * as React from "react"
import { toast } from "sonner"
import { MAX_FAVORITES, NO_MENU_PREFS, toggle, type MenuPrefs } from "@/lib/menu-prefs"
import { saveMenuPrefs } from "@/server/actions/menu"

type Value = MenuPrefs & { toggleFavorite: (href: string) => void; makeFirst: (href: string) => void; toggleGroup: (group: string) => void }
const Context = React.createContext<Value>({ ...NO_MENU_PREFS, toggleFavorite: () => {}, makeFirst: () => {}, toggleGroup: () => {} })
export const useMenuPrefs = () => React.useContext(Context)

/** Las favoritas y los grupos cerrados de quien usa la app: los comparten la barra lateral, el menú del celular y el buscador. */
export function MenuPrefsProvider({ initial, children }: { initial: MenuPrefs; children: React.ReactNode }) {
  const [prefs, setPrefs] = React.useState(initial)
  const latest = React.useRef(initial)

  const save = React.useCallback((next: MenuPrefs) => {
    const before = latest.current
    latest.current = next
    setPrefs(next)
    const undo = (message: string) => {
      // Si mientras tanto tocó otra cosa, esa versión es la que vale.
      if (latest.current === next) {
        latest.current = before
        setPrefs(before)
      }
      toast.error(message)
    }
    saveMenuPrefs(next).then(
      (r) => void (r.ok || undo(r.message)),
      () => undo("No pudimos guardar tu menú. Revisa tu conexión."),
    )
  }, [])

  const value = React.useMemo<Value>(
    () => ({
      ...prefs,
      toggleFavorite: (href) => {
        const { favorites } = latest.current
        if (!favorites.includes(href) && favorites.length >= MAX_FAVORITES) return void toast.info(`Puedes tener hasta ${MAX_FAVORITES} favoritas. Quita una para agregar otra.`)
        save({ ...latest.current, favorites: toggle(favorites, href) })
      },
      makeFirst: (href) => save({ ...latest.current, favorites: [href, ...latest.current.favorites.filter((h) => h !== href)] }),
      toggleGroup: (group) => save({ ...latest.current, closedGroups: toggle(latest.current.closedGroups, group) }),
    }),
    [prefs, save],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}
