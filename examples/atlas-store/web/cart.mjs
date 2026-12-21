import { subtotal } from "./pricing.mjs";
import { shipping } from "./shipping.mjs";
import { rebate } from "./offers.mjs";

export function cartTotal(price = 120, count = 3) {
  return shipping(rebate(subtotal(price, count), 20), 15);
}
