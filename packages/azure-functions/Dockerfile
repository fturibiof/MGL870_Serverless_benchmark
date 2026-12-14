FROM mcr.microsoft.com/azure-functions/node:4-node22

ENV AzureWebJobsScriptRoot=/home/site/wwwroot \
    AzureFunctionsJobHost__Logging__Console__IsEnabled=true

WORKDIR /home/site/wwwroot

COPY package.json tsconfig.json host.json index.ts ./
COPY src ./src

RUN npm install && \
    npm run build && \
    npm prune --omit=dev
