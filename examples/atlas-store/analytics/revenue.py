def revenue(orders):
    return sum(order["total"] for order in orders)
