// Pruebas del menú personal: favoritas y grupos cerrados.
// Correr con:  npm run test:menu

import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { cleanMenuPrefs, favoriteItems, MAX_FAVORITES, mobileShortcut, toggle } from "@/lib/menu-prefs"
import { NAV_ITEMS, navItemsFor } from "@/lib/navigation"

describe("menú personal", () => {
  test("se guarda limpio: sin repetidos, sin secciones que no existen y con un máximo", () => {
    const all = NAV_ITEMS.map((i) => i.href)
    assert.deepEqual(cleanMenuPrefs({ favorites: ["/dashboard/caja", "/dashboard/caja", "/admin", "https://malo.cl"], closedGroups: ["Finanzas", "Otro"] }), { favorites: ["/dashboard/caja"], closedGroups: ["Finanzas"] })
    assert.equal(cleanMenuPrefs({ favorites: all, closedGroups: [] }).favorites.length, MAX_FAVORITES)
    assert.deepEqual(toggle(toggle(["a"], "b"), "a"), ["b"])
  })
  test("una favorita no abre lo que el rol no permite, y respeta el orden elegido", () => {
    const favorites = ["/dashboard/balance", "/dashboard/ventas", "/dashboard/clientes"]
    assert.deepEqual(favoriteItems(navItemsFor("EMPLOYEE"), favorites).map((i) => i.label), ["Ventas", "Clientes"])
    assert.equal(mobileShortcut(navItemsFor("OWNER"), favorites)?.label, "Balance y retiros")
    assert.equal(mobileShortcut(navItemsFor("EMPLOYEE"), favorites)?.label, "Clientes")
    assert.equal(mobileShortcut(navItemsFor("EMPLOYEE"), ["/dashboard", "/dashboard/ventas"]), null)
  })
})
