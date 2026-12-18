[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$')]
  [string]$BucketName,

  [Parameter(Mandatory = $true)]
  [string]$Region
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
  throw 'AWS CLI is required. Install AWS CLI v2 and configure AWS access locally first.'
}

& aws sts get-caller-identity --query Account --output text --region $Region
if ($LASTEXITCODE -ne 0) {
  throw 'AWS authentication failed. Run aws configure sso or configure a local AWS profile, then retry.'
}

& aws s3 sync $PSScriptRoot "s3://$BucketName" --region $Region --exclude 'README.md' --exclude 'deploy.ps1'
if ($LASTEXITCODE -ne 0) {
  throw 'S3 upload failed. Check the bucket name, region, and permissions for this bucket.'
}

Write-Output "Portfolio files uploaded to s3://$BucketName"
