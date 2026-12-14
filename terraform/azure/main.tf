terraform {
  required_version = ">= 1.6.0"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
  backend "local" {}
}

provider "azurerm" {
  features {
    resource_group {
      # Allow Terraform to clean up RG even if Azure auto-created sub-resources
      prevent_deletion_if_contains_resources = false
    }
  }
  subscription_id = var.subscription_id
}

locals {
  prefix       = "${var.project_name}-${var.environment}"
  storage_name = substr(replace(lower("${var.project_name}${var.environment}sa"), "-", ""), 0, 24)
  acr_name     = substr(replace(lower("${var.project_name}${var.environment}acr"), "-", ""), 0, 50)
}

# ── Resource Group ────────────────────────────────────────────────────────────

resource "azurerm_resource_group" "this" {
  name     = "${local.prefix}-rg"
  location = var.location
}

# ── Storage Account + Queue (for Order Events & Functions host) ───────────────

resource "azurerm_storage_account" "this" {
  name                     = local.storage_name
  resource_group_name      = azurerm_resource_group.this.name
  location                 = azurerm_resource_group.this.location
  account_tier             = "Standard"
  account_replication_type = "LRS"
}

resource "azurerm_storage_queue" "order_events" {
  name               = "order-events"
  storage_account_id = azurerm_storage_account.this.id
}

# ── Container Registry (holds the Azure Functions container image) ────────────

resource "azurerm_container_registry" "this" {
  name                = local.acr_name
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  sku                 = "Basic"
  admin_enabled       = true
}

# ── Cosmos DB (Serverless mode) ───────────────────────────────────────────────

resource "azurerm_cosmosdb_account" "this" {
  name                = "${local.prefix}-cosmos"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  offer_type          = "Standard"
  kind                = "GlobalDocumentDB"

  capabilities {
    name = "EnableServerless"
  }

  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.this.location
    failover_priority = 0
  }

  free_tier_enabled = var.cosmos_free_tier
}

resource "azurerm_cosmosdb_sql_database" "benchmark" {
  name                = "benchmark"
  resource_group_name = azurerm_resource_group.this.name
  account_name        = azurerm_cosmosdb_account.this.name
}

resource "azurerm_cosmosdb_sql_container" "orders" {
  name                = "orders"
  resource_group_name = azurerm_resource_group.this.name
  account_name        = azurerm_cosmosdb_account.this.name
  database_name       = azurerm_cosmosdb_sql_database.benchmark.name
  partition_key_paths = ["/id"]
}

resource "azurerm_cosmosdb_sql_container" "inventory" {
  name                = "inventory"
  resource_group_name = azurerm_resource_group.this.name
  account_name        = azurerm_cosmosdb_account.this.name
  database_name       = azurerm_cosmosdb_sql_database.benchmark.name
  partition_key_paths = ["/sku"]
}

resource "azurerm_cosmosdb_sql_container" "payments" {
  name                = "payments"
  resource_group_name = azurerm_resource_group.this.name
  account_name        = azurerm_cosmosdb_account.this.name
  database_name       = azurerm_cosmosdb_sql_database.benchmark.name
  partition_key_paths = ["/orderId"]
}

# ── Log Analytics + Application Insights ──────────────────────────────────────

resource "azurerm_log_analytics_workspace" "this" {
  name                = "${local.prefix}-logs"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
}

resource "azurerm_application_insights" "this" {
  name                = "${local.prefix}-appinsights"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  workspace_id        = azurerm_log_analytics_workspace.this.id
  application_type    = "Node.JS"
}

# ── Azure Container Apps (Consumption / Scale-to-Zero Serverless) ─────────────
# Replaces Y1 App Service Plan (which has 0 quota on student subscriptions).
# Scales to 0 replicas when idle and auto-scales up to 10 replicas on HTTP load.

resource "azurerm_container_app_environment" "this" {
  name                       = "${local.prefix}-cae"
  location                   = azurerm_resource_group.this.location
  resource_group_name        = azurerm_resource_group.this.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.this.id
}

resource "azurerm_container_app" "this" {
  name                         = "${local.prefix}-func"
  container_app_environment_id = azurerm_container_app_environment.this.id
  resource_group_name          = azurerm_resource_group.this.name
  revision_mode                = "Single"

  registry {
    server               = azurerm_container_registry.this.login_server
    username             = azurerm_container_registry.this.admin_username
    password_secret_name = "acr-password"
  }

  secret {
    name  = "acr-password"
    value = azurerm_container_registry.this.admin_password
  }

  ingress {
    external_enabled = true
    target_port      = 80

    traffic_weight {
      percentage      = 100
      latest_revision = true
    }
  }

  template {
    min_replicas = 0
    max_replicas = 10

    http_scale_rule {
      name                = "http-scaling"
      concurrent_requests = "10"
    }

    container {
      name   = "azure-functions"
      image  = "${azurerm_container_registry.this.login_server}/azure-functions:${var.image_tag}"
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "FUNCTIONS_WORKER_RUNTIME"
        value = "node"
      }
      env {
        name  = "COSMOS_CONNECTION_STRING"
        value = azurerm_cosmosdb_account.this.primary_sql_connection_string
      }
      env {
        name  = "COSMOS_DATABASE_NAME"
        value = azurerm_cosmosdb_sql_database.benchmark.name
      }
      env {
        name  = "AZURE_STORAGE_CONNECTION_STRING"
        value = azurerm_storage_account.this.primary_connection_string
      }
      env {
        name  = "ORDER_QUEUE_NAME"
        value = azurerm_storage_queue.order_events.name
      }
      env {
        name  = "PAYMENT_DECLINE_RATE"
        value = "0.05"
      }
      env {
        name  = "PAYMENT_MIN_DELAY_MS"
        value = "50"
      }
      env {
        name  = "PAYMENT_MAX_DELAY_MS"
        value = "150"
      }
      env {
        name  = "APPLICATIONINSIGHTS_CONNECTION_STRING"
        value = azurerm_application_insights.this.connection_string
      }
      env {
        name  = "AzureWebJobsStorage"
        value = azurerm_storage_account.this.primary_connection_string
      }
    }
  }
}
