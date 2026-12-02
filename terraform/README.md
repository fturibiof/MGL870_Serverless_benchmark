# Serverless Benchmark — Terraform

This directory contains all Infrastructure as Code (IaC) for the **MGL870 Serverless Benchmark** project.

## Design Goals

| Goal | How it is achieved |
|---|---|
| **AWS-first, cloud-flexible** | Every resource lives inside a focused module. Swapping a module implementation (e.g. SQS → Google Pub/Sub) only requires changing one directory and the `provider` block. |
| **Environment parity** | `environments/dev` and `environments/prod` share the same module set; only variable values differ. |
| **Least-privilege IAM** | A dedicated `iam` module generates per-function execution roles scoped to exactly the resources each Lambda needs. |
| **Benchmark-ready** | Outputs expose ARNs and URLs consumed by the load-testing harness. |

## Directory Layout

```
terraform/
├── environments/
│   ├── dev/          # Non-prod: lower memory, on-demand DynamoDB, no DLQ alarm
│   └── prod/         # Prod: provisioned concurrency, DLQ alarm, CloudWatch dashboard
└── modules/
    ├── lambda/        # Lambda function + alias + log group
    ├── api-gateway/   # HTTP API (API GW v2) → Lambda integration
    ├── dynamodb/      # Orders table (PAY_PER_REQUEST or PROVISIONED)
    ├── sqs/           # Order-events queue + optional DLQ
    └── iam/           # Execution role + inline policies
```

## Quick Start

```bash
# 1. Authenticate
export AWS_PROFILE=your-profile   # or set AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY

# 2. Bootstrap state backend (first time only)
cd environments/dev
terraform init

# 3. Plan & apply
terraform plan -out=tfplan
terraform apply tfplan
```

## State Backend

Remote state is configured via `backend.tf` inside each environment.
Update the `bucket`, `key`, and `region` values before your first `init`.

## Extending to Another Cloud

1. Create a new provider block inside `environments/<env>/providers.tf`.
2. Write a parallel module (e.g. `modules/gcp-function/`) mirroring the same
   input/output variable contracts as the existing `modules/lambda/`.
3. Wire it from the environment's `main.tf`.

The domain code in `packages/core/` stays untouched — clean architecture pays off here.
