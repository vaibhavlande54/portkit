// A working mixed-language example. Sources are also available under examples/.
export const sample = {
  'api/main.php': `<?php
require_once "pricing.php";
require_once "shipping.php";

$items = subtotal(120, 3);
$discount = rebate($items, 20);
$total = shipping($discount, 15);
echo "total=", $total, "\\n";
`,
  'api/pricing.php': `<?php
function subtotal(int $price, int $quantity): int {
    return $price * $quantity;
}

function rebate(int $subtotal, int $discount): int {
    return $subtotal - $discount;
}
`,
  'api/shipping.php': `<?php
function shipping(int $subtotal, int $fee): int {
    return $subtotal + $fee;
}
`,
  'web/cart.mjs': `import { subtotal } from "./pricing.mjs";
import { shipping } from "./shipping.mjs";
import { rebate } from "./offers.mjs";

export function cartTotal(price = 120, count = 3) {
  return shipping(rebate(subtotal(price, count), 20), 15);
}
`,
  'web/pricing.mjs': `/**
 * @param {number} price
 * @param {number} count
 * @returns {number}
 */
export function subtotal(price, count) {
  return price * count;
}
`,
  'web/offers.mjs': `export function rebate(amount = 0, discount = 0) {
  return amount - discount;
}
`,
  'web/shipping.mjs': `export function shipping(amount = 0, fee = 0) {
  return amount + fee;
}
`,
  'web/format.mjs': `export function format(cents = 0) {
  return (cents / 100).toFixed(2);
}
`,
  'tests/cart.mjs': `import assert from "node:assert/strict";
import { cartTotal } from "../web/cart.mjs";
import { format } from "../web/format.mjs";
assert.equal(cartTotal(), 355);
assert.equal(cartTotal(25, 1), 20);
assert.equal(format(355), "3.55");
console.log("total=" + cartTotal());
`,
  'analytics/revenue.py': `def revenue(orders):
    return sum(order["total"] for order in orders)
`,
  'analytics/test_revenue.py': `from revenue import revenue

assert revenue([{"total": 200}, {"total": 155}]) == 355
assert revenue([]) == 0
`,
  'styles/cart.css': `.cart { display: grid; gap: 1rem; }
.cart output { font-variant-numeric: tabular-nums; }
`,
  'styles/theme.css': `:root { color-scheme: light dark; --accent: #24ceaa; }
`,
  'db/orders.sql': `CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  total INTEGER NOT NULL
);
`,
  'db/revenue.sql': `SELECT SUM(total) AS revenue FROM orders;
`,
  'fixtures/cart.json': `{"price":120,"count":3,"fee":15,"discount":20,"expected":355}
`,
}
