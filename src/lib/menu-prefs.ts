import { NAV_GROUPS, NAV_ITEMS, type NavItem } from "@/lib/navigation"

export type MenuPrefs = { favorites: string[]; closedGroups: string[] }
export const NO_MENU_PREFS: MenuPrefs = { favorites: [], closedGroups: [] }
export const MAX_FAVORITES = 6

const HREFS = new Set(NAV_ITEMS.map((i) => i.href))
const GROUPS = new Set<string>(NAV_GROUPS)

/** Lo que se guarda: sin repetidos, sin secciones que ya no existen y sin pasar del máximo. */
export function cleanMenuPrefs(p: MenuPrefs): MenuPrefs {
  return {
    favorites: [...new Set(p.favorites)].filter((h) => HREFS.has(h)).slice(0, MAX_FAVORITES),
    closedGroups: [...new Set(p.closedGroups)].filter((g) => GROUPS.has(g)),
  }
}

export const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value])

/** Las favoritas que esta persona puede ver, en el orden en que las eligió (si le quitan un permiso, la sección no aparece). */
export function favoriteItems(items: NavItem[], favorites: string[]) {
  return favorites.map((href) => items.find((i) => i.href === href)).filter((i): i is NavItem => Boolean(i))
}
/** El acceso propio de la barra de abajo del celular: la primera favorita que no esté ya en esa barra. */
export function mobileShortcut(items: NavItem[], favorites: string[]) {
  return favoriteItems(items, favorites).find((i) => i.href !== "/dashboard" && i.href !== "/dashboard/ventas") ?? null
}
