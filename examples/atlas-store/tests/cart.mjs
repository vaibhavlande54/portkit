import assert from "node:assert/strict";
import { cartTotal } from "../web/cart.mjs";
import { format } from "../web/format.mjs";
assert.equal(cartTotal(), 355);
assert.equal(cartTotal(25, 1), 20);
assert.equal(format(355), "3.55");
console.log("total=" + cartTotal());
