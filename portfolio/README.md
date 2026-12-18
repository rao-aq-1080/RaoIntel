# RAOINTEL Project Portfolio

This is a standalone, static project showcase. It does not depend on or change
the RAOINTEL frontend or backend. Keep `index.html`, `styles.css`,
`raosync-logo.svg`, and `raosync-bg.png` together when deploying.

## Preview locally

Open `index.html` in a browser, or serve this folder with any static file
server. No build step or package installation is required.

## Publish to Amazon S3

### 1. Create a bucket

In the AWS Console, create a new S3 bucket with a globally unique name in your
preferred region. Keep this portfolio separate from any bucket used by the
RAOINTEL app or its data.

### 2. Enable static website hosting

In the bucket's **Properties** tab, enable **Static website hosting**, choose
**Host a static website**, and set the index document to `index.html`.

For the simplest S3 website-endpoint setup, the site must be publicly readable.
In **Permissions**, review the bucket's Block Public Access settings and use a
bucket policy that grants only `s3:GetObject` on this bucket's objects. Do not
make any other project buckets or data public. S3 website endpoints use HTTP;
use CloudFront in front of the bucket if you need HTTPS or a private bucket.

### 3. Configure local AWS access

Install AWS CLI v2 and configure a local profile. Prefer AWS IAM Identity
Center/SSO with least-privilege access to this bucket. Do not share access keys
or passwords in chat. Verify the profile locally:

```powershell
aws configure sso
aws sso login
aws sts get-caller-identity
```

The identity used for deployment needs permission to list and upload objects
in this portfolio bucket. It does not need access to the RAOINTEL app or data.

### 4. Upload the site files

Run this from the `portfolio` folder, replacing the bucket name and region:

```powershell
.\deploy.ps1 -BucketName YOUR-UNIQUE-BUCKET-NAME -Region YOUR-AWS-REGION
```

The upload script only syncs this folder's website files; it excludes this
README and the script itself, and does not delete remote files. The S3 static
website URL appears in the bucket's **Properties** tab after hosting is enabled.

## Updating the site

Edit `index.html` or `styles.css`, then rerun the `deploy.ps1` command to
publish the updated files.
