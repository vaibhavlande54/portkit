<?php
function subtotal(int $price, int $quantity): int {
    return $price * $quantity;
}

function rebate(int $subtotal, int $discount): int {
    return $subtotal - $discount;
}
