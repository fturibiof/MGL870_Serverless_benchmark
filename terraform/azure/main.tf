terraform {
  required_version = ">= 1.6.0"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
  # Using local backend — no storage account needed before first deploy.
  # Switch to azurerm backend later if you want shared remote state.
  backend "local" {}
}

provider "azurerm" {
  features {}
  # Authenticate before running:  az login
}

locals {
  prefix = "${var.project_name}-${var.environment}"
  # Storage account names: lowercase alphanumeric, 3-24 chars
  storage_name = replace(lower("${var.project_name}${var.environment}sa"), "-", "")
}

# ── Resource Group ────────────────────────────────────────────────────────────

resource "azurerm_resource_group" "this" {
  name     = "${local.prefix}-rg"
  location = var.location
}

# ── Storage Account (required for Functions + Queue Storage) ──────────────────

resource "azurerm_storage_account" "this" {
  name                     = substr(local.storage_name, 0, 24)
  resource_group_name      = azurerm_resource_group.this.name
  location                 = azurerm_resource_group.this.location
  account_tier             = "Standard"
  account_replication_type = "LRS" # cheapest — single region
}

resource "azurerm_storage_queue" "order_events" {
  name                 = "order-events"
  storage_account_name = azurerm_storage_account.this.name
}

# ── Cosmos DB (Serverless mode — pay per request, no minimum cost) ────────────

resource "azurerm_cosmosdb_account" "this" {
  name                = "${local.prefix}-cosmos"
  location            = azurerm_resource_group.this.location
  resource_group_name = azurerm_resource_group.this.name
  offer_type          = "Standard"
  kind                = "GlobalDocumentDB"

  # Serverless: pay per Request Unit consumed, no provisioned throughput charge
  capabilities {
    name = "EnableServerless"
  }

  # Session consistency is a good balance of performance and consistency
  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.this.location
    failover_priority = 0
  }

  # Set to true to use the free tier (1000 RU/s + 25 GB free).
  # Note: only ONE free-tier account is allowed per Azure subscription.
  # Set to false if you already have a free-tier Cosmos DB account.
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

# ── Application Insights (monitoring — free up to 5 GB/month) ────────────────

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

# ── Function App (Consumption = Serverless, pay per invocation) ───────────────

resource "azurerm_service_plan" "this" {
  name                = "${local.prefix}-plan"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location
  os_type             = "Linux"
  sku_name            = "Y1" # Y1 = Consumption plan (serverless)
}

resource "azurerm_linux_function_app" "this" {
  name                = "${local.prefix}-func"
  resource_group_name = azurerm_resource_group.this.name
  location            = azurerm_resource_group.this.location

  storage_account_name       = azurerm_storage_account.this.name
  storage_account_access_key = azurerm_storage_account.this.primary_access_key
  service_plan_id            = azurerm_service_plan.this.id

  site_config {
    application_stack {
      node_version = "22"
    }
  }

  app_settings = {
    # Runtime
    FUNCTIONS_WORKER_RUNTIME = "node"
    WEBSITE_RUN_FROM_PACKAGE = "1" # deploy by uploading a ZIP

    # Cosmos DB
    COSMOS_CONNECTION_STRING = azurerm_cosmosdb_account.this.primary_sql_connection_string
    COSMOS_DATABASE_NAME     = azurerm_cosmosdb_sql_database.benchmark.name

    # Azure Queue Storage
    AZURE_STORAGE_CONNECTION_STRING = azurerm_storage_account.this.primary_connection_string
    ORDER_QUEUE_NAME                = azurerm_storage_queue.order_events.name

    # Payment simulator tuning
    PAYMENT_DECLINE_RATE = "0.05"
    PAYMENT_MIN_DELAY_MS = "50"
    PAYMENT_MAX_DELAY_MS = "150"

    # Application Insights
    APPINSIGHTS_INSTRUMENTATIONKEY        = azurerm_application_insights.this.instrumentation_key
    APPLICATIONINSIGHTS_CONNECTION_STRING = azurerm_application_insights.this.connection_string

    # Required by the Functions host for triggers/bindings internal storage
    AzureWebJobsStorage = azurerm_storage_account.this.primary_connection_string
  }
}
