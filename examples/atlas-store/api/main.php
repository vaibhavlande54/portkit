<?php
require_once "pricing.php";
require_once "shipping.php";

$items = subtotal(120, 3);
$discount = rebate($items, 20);
$total = shipping($discount, 15);
echo "total=", $total, "\n";
