# -----------------------------------------------------------------------------
# Module: dynamodb
#
# Generic DynamoDB table module.
# The CustomerOrdersIndex GSI is optional (enable_customer_gsi = true)
# so the same module works for orders (needs GSI) and for inventory/payments
# (simple PK-only tables).
# -----------------------------------------------------------------------------

resource "aws_dynamodb_table" "orders" {
  name         = var.table_name
  billing_mode = var.billing_mode

  read_capacity  = var.billing_mode == "PROVISIONED" ? var.read_capacity : null
  write_capacity = var.billing_mode == "PROVISIONED" ? var.write_capacity : null

  # Primary key — always a string "id" (or "sku" for inventory; override via hash_key)
  hash_key = var.hash_key

  attribute {
    name = var.hash_key
    type = "S"
  }

  # Optional GSI attributes (only declared when GSI is enabled)
  dynamic "attribute" {
    for_each = var.enable_customer_gsi ? [1] : []
    content {
      name = "customerId"
      type = "S"
    }
  }

  dynamic "attribute" {
    for_each = var.enable_customer_gsi ? [1] : []
    content {
      name = "createdAt"
      type = "S"
    }
  }

  dynamic "global_secondary_index" {
    for_each = var.enable_customer_gsi ? [1] : []
    content {
      name            = "CustomerOrdersIndex"
      hash_key        = "customerId"
      range_key       = "createdAt"
      projection_type = "ALL"

      read_capacity  = var.billing_mode == "PROVISIONED" ? var.gsi_read_capacity : null
      write_capacity = var.billing_mode == "PROVISIONED" ? var.gsi_write_capacity : null
    }
  }

  point_in_time_recovery {
    enabled = var.enable_pitr
  }

  ttl {
    enabled        = var.ttl_enabled
    attribute_name = var.ttl_attribute
  }

  tags = merge(var.tags, {
    Module = "dynamodb"
  })
}
