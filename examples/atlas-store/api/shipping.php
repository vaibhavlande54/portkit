<?php
function shipping(int $subtotal, int $fee): int {
    return $subtotal + $fee;
}
