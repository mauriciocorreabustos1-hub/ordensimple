// Montos dentro de una frase, en cualquiera de las monedas de la app: "$1.234", "US$12,50", "S/ 5,00", "12,50 €".
const MONEY = /(-?(?:US\$|S\/|COP|MXN|ARS|\$)\s?\d[\d.,]*\d|-?(?:US\$|S\/|COP|MXN|ARS|\$)\s?\d|-?\d[\d.,]*\s?€)/

/** Un texto con montos escritos adentro: en modo privado se difuminan solo los montos y la frase se sigue leyendo. */
export function PrivateText({ children }: { children: string }) {
  return children.split(MONEY).map((part, i) =>
    i % 2 ? (
      <span key={i} data-amount>
        {part}
      </span>
    ) : (
      part
    ),
  )
}
