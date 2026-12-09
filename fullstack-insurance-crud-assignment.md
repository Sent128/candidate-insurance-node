# 🧩 Take-Home Assignment: Insurance Policy Management System

> **ตำแหน่ง:** Full-Stack Developer (React/Next.js + .NET Core)
> **เวลาที่ให้:** 5–7 วันปฏิทิน (คาดว่าใช้เวลาทำจริงประมาณ 10–14 ชั่วโมง)
> **ส่งงาน:** ลิงก์ Git repository (GitLab/GitHub) แบบ public หรือ invite ผู้สัมภาษณ์

---

## 1. โจทย์ (Scenario)

บริษัทประกันต้องการระบบหลังบ้านสำหรับให้เจ้าหน้าที่จัดการ **ลูกค้า (Customer)** และ **กรมธรรม์ (Policy)**
ให้ผู้สมัครสร้างระบบ Full-Stack ที่มี CRUD ครบ พร้อม Unit Test, Docker และ CI/CD pipeline

งานแบ่งเป็น 3 ระดับ:

- **Level 1 – Required** ต้องทำให้ครบ (ใช้ตัดสินผ่าน/ไม่ผ่าน)
- **Level 2 – Recommended** ทำแล้วได้คะแนนเพิ่มมาก
- **Level 3 – Bonus** ตรงกับ Nice-to-have ของตำแหน่ง ทำบางข้อก็ได้

> ทำ Level 1 ให้ดีและสะอาด ดีกว่าทำทุก Level แบบครึ่ง ๆ กลาง ๆ

---

## 2. Tech Stack ที่ต้องใช้

| Layer | Required | Bonus ทางเลือก |
|---|---|---|
| Frontend | React + **Next.js 14+ (App Router)**, TypeScript | SvelteKit (ทำหน้าเดียวกันเป็น app ที่ 2) |
| Backend | **.NET 8 Web API** + **Entity Framework Core** | Go + **Gin** (batch service) |
| Database | **PostgreSQL** หรือ **SQL Server** (เลือก 1) | รองรับทั้ง 2 DB ผ่าน config |
| Testing | xUnit (+ Moq/NSubstitute, FluentAssertions), Jest/Vitest + React Testing Library | Testcontainers, Playwright |
| DevOps | Git, **Docker + docker-compose**, **GitLab CI/CD** | Kubernetes manifests / Helm |

---

## 3. Domain Model

### 3.1 Customer

| Field | Type | Rule |
|---|---|---|
| `id` | GUID / int | PK |
| `nationalId` | string(13) | Required, **ตัวเลข 13 หลัก + ผ่าน checksum บัตรประชาชนไทย**, unique |
| `firstName` | string(100) | Required |
| `lastName` | string(100) | Required |
| `dateOfBirth` | date | Required, ต้องไม่เป็นวันในอนาคต |
| `email` | string(200) | Required, รูปแบบ email ถูกต้อง, unique |
| `phone` | string(20) | Optional, ตัวเลข 9–10 หลัก |
| `createdAt` / `updatedAt` | datetime (UTC) | ระบบกำหนดเอง |
| `isDeleted` | bool | Soft delete |

### 3.2 Policy

| Field | Type | Rule |
|---|---|---|
| `id` | GUID / int | PK |
| `policyNumber` | string | ระบบ generate อัตโนมัติ รูปแบบ `POL-YYYYMMDD-XXXX` (running number ต่อวัน), unique |
| `customerId` | FK | Required, ต้องเป็นลูกค้าที่มีอยู่และไม่ถูกลบ |
| `productType` | enum | `Life`, `Health`, `Motor`, `Travel` |
| `sumInsured` | decimal(18,2) | > 0 |
| `premium` | decimal(18,2) | > 0 และ ≤ `sumInsured` |
| `startDate` | date | Required |
| `endDate` | date | ต้อง > `startDate` และระยะคุ้มครองไม่เกิน 1 ปี (ยกเว้น `Life` ไม่เกิน 30 ปี) |
| `status` | enum | `Draft`, `Active`, `Cancelled`, `Expired` |
| `cancelReason` | string(500) | Required เมื่อ status = `Cancelled` |
| `rowVersion` | concurrency token | Optimistic concurrency (Level 2) |

### 3.3 Business Rules (ส่วนนี้คือหัวใจของ Unit Test)

1. **อายุผู้เอาประกัน** ณ `startDate` ต้องอยู่ระหว่าง 18–70 ปี (`Travel` 1–80 ปี)
2. **State machine ของ Policy:**
   ```
   Draft ──activate──► Active ──cancel──► Cancelled
     │                   │
     └──cancel──► Cancelled   └──(batch, endDate < today)──► Expired
   ```
   - แก้ไข (PUT) ได้เฉพาะ `Draft`
   - ลบได้เฉพาะ `Draft` (soft delete)
   - Transition อื่นนอกจากนี้ → error `409 Conflict`
3. **ลบลูกค้าไม่ได้** ถ้ายังมี Policy ที่ `Active` อยู่ → `409 Conflict`
4. `nationalId` และ `email` ห้ามซ้ำกับลูกค้าที่ยังไม่ถูกลบ → `409 Conflict`
5. เวลาทั้งหมดเก็บเป็น UTC

---

## 4. API Specification (Level 1)

Base URL: `/api/v1`

### Customers
| Method | Endpoint | Description |
|---|---|---|
| GET | `/customers?page=1&pageSize=20&search=` | List + pagination + ค้นหาจากชื่อ/email/nationalId |
| GET | `/customers/{id}` | ดูรายละเอียด (รวมจำนวน policy) |
| POST | `/customers` | สร้าง |
| PUT | `/customers/{id}` | แก้ไข |
| DELETE | `/customers/{id}` | Soft delete |

### Policies
| Method | Endpoint | Description |
|---|---|---|
| GET | `/policies?page=&pageSize=&status=&customerId=&productType=` | List + filter + pagination |
| GET | `/policies/{id}` | ดูรายละเอียด |
| POST | `/policies` | สร้าง (status เริ่มต้น = `Draft`) |
| PUT | `/policies/{id}` | แก้ไข (เฉพาะ Draft) |
| DELETE | `/policies/{id}` | Soft delete (เฉพาะ Draft) |
| POST | `/policies/{id}/activate` | Draft → Active |
| POST | `/policies/{id}/cancel` | body: `{ "reason": "..." }` |

### Response Convention
- List response:
  ```json
  { "items": [...], "page": 1, "pageSize": 20, "totalItems": 135, "totalPages": 7 }
  ```
- Error response ใช้ **RFC 7807 ProblemDetails**:
  ```json
  {
    "type": "https://example.com/errors/validation",
    "title": "Validation failed",
    "status": 400,
    "errors": { "premium": ["Premium must not exceed sum insured."] },
    "traceId": "00-abc..."
  }
  ```
- Status codes: `200`, `201` (+ `Location` header), `204`, `400`, `401`, `403`, `404`, `409`, `500`
- มี **Swagger/OpenAPI** ที่ `/swagger`
- มี health check ที่ `/health`

---

## 5. Frontend Requirements (Next.js)

### Level 1
- หน้า **Customer List**: ตาราง, pagination, search box (debounce), ปุ่ม Create/Edit/Delete
- หน้า **Customer Form** (create/edit) พร้อม client-side validation (แนะนำ `react-hook-form` + `zod`)
- หน้า **Customer Detail**: ข้อมูลลูกค้า + รายการ Policy ของลูกค้า
- หน้า **Policy List**: filter ตาม status/productType
- หน้า **Policy Form** + ปุ่ม Activate / Cancel (มี dialog ให้กรอกเหตุผล) — แสดงปุ่มตาม status ที่ทำได้จริง
- แสดง error จาก ProblemDetails ให้ผู้ใช้เข้าใจได้ (field error ติดกับ input)
- Loading state / empty state / error state
- อย่างน้อย **1 หน้าที่ใช้ Server-Side Rendering** (Server Component fetch ข้อมูล) และอธิบายใน README ว่าทำไมเลือก SSR/CSR ในแต่ละหน้า
- เก็บ API base URL ใน environment variable (`NEXT_PUBLIC_API_URL` หรือ server-only env)

### Level 2
- ใช้ Server Actions หรือ Route Handler เป็น BFF เพื่อไม่ให้ token อยู่ฝั่ง browser
- หน้า Login + ซ่อนปุ่มตาม role

---

## 6. Backend Requirements (.NET)

### Level 1
- โครงสร้างแยก layer ชัดเจน (แนะนำ Clean Architecture แบบเบา ๆ):
  ```
  backend/
  ├── src/
  │   ├── PolicyHub.Api/            # Controllers / Minimal API, middleware, DI
  │   ├── PolicyHub.Application/    # Services, DTOs, validators, interfaces
  │   ├── PolicyHub.Domain/         # Entities, enums, domain rules (ไม่มี dependency ภายนอก)
  │   └── PolicyHub.Infrastructure/ # EF Core DbContext, configurations, migrations, repositories
  └── tests/
      ├── PolicyHub.UnitTests/
      └── PolicyHub.IntegrationTests/   # Level 2
  ```
- EF Core:
  - ใช้ **Fluent API configuration** (`IEntityTypeConfiguration<T>`) ไม่ใช่ใส่ attribute เต็ม entity
  - มี **Migrations** ใน repo และ apply ตอน start (dev) หรือผ่านคำสั่ง
  - Global query filter สำหรับ soft delete
  - Unique index สำหรับ `nationalId`, `email`, `policyNumber`
  - Query ฝั่ง read ใช้ `AsNoTracking()` และ projection เป็น DTO
  - Seed ข้อมูลตัวอย่าง (ลูกค้า ≥ 10, policy ≥ 20)
- Validation ด้วย **FluentValidation** (หรือ DataAnnotations ที่ทดสอบได้)
- Global exception handling middleware → ProblemDetails (ห้ามคืน stack trace ใน production)
- Structured logging (Serilog หรือ built-in `ILogger`) พร้อม correlation/trace id
- Configuration ผ่าน `appsettings.json` + environment variables (**ห้าม commit secret**)

### Level 2
- **JWT Authentication** + 2 roles (seed user ได้เลย):
  - `Admin` – ทำได้ทุกอย่าง
  - `Viewer` – GET อย่างเดียว
- Optimistic concurrency ด้วย `rowVersion` → `409` เมื่อชนกัน
- Integration test ด้วย `WebApplicationFactory` + Testcontainers (PostgreSQL/SQL Server จริง)

---

## 7. Security Checklist (OWASP) — Required

ผู้สมัครต้องเขียนใน `SECURITY.md` ว่าจัดการข้อใดอย่างไร:

| OWASP Top 10 | สิ่งที่คาดหวัง |
|---|---|
| A01 Broken Access Control | ตรวจ role ที่ backend ไม่ใช่แค่ซ่อนปุ่ม (Level 2) |
| A02 Cryptographic Failures | ไม่เก็บ secret ใน repo, ใช้ env/secret, password hash (ถ้ามี login) |
| A03 Injection | ใช้ EF Core / parameterized query, ห้าม string concat SQL, ระวัง `FromSqlRaw` |
| A04 Insecure Design | Business rule บังคับที่ domain/service ไม่ใช่ frontend อย่างเดียว |
| A05 Security Misconfiguration | CORS กำหนด origin ชัดเจน, ปิด Swagger ใน production, security headers |
| A07 Auth Failures | JWT มี expiry, validate issuer/audience/signing key |
| A09 Logging Failures | Log event สำคัญ แต่ **ห้าม log ข้อมูลส่วนบุคคล** (nationalId ต้อง mask เช่น `1-2345-xxxxx-xx-1`) |
| XSS | ไม่ใช้ `dangerouslySetInnerHTML` กับ input ผู้ใช้ |
| Mass Assignment | รับ request เป็น DTO ไม่ bind เข้า entity ตรง ๆ |

---

## 8. Unit Test Requirements

### 8.1 Backend (Required)
- Framework: **xUnit** + **FluentAssertions** + **Moq/NSubstitute**
- **Coverage ≥ 70%** ใน `Domain` + `Application` layer (วัดด้วย coverlet)
- ต้องมี test ครอบคลุมอย่างน้อย:
  - [ ] Thai National ID checksum (valid / invalid / ความยาวผิด / มีตัวอักษร)
  - [ ] การคำนวณอายุ ณ startDate (รวมกรณีวันเกิด 29 ก.พ. และวันเกิดพอดี)
  - [ ] `premium ≤ sumInsured`, `endDate > startDate`, ระยะคุ้มครองตาม productType
  - [ ] **State transition ทุกเส้น** ทั้งที่อนุญาตและไม่อนุญาต (ใช้ `[Theory]` + `[InlineData]`)
  - [ ] ลบลูกค้าที่มี Active policy → ได้ error
  - [ ] Policy number generator (format, running number, ขึ้นวันใหม่ reset)
  - [ ] Validator ของ request DTO
- ห้ามใช้ `DateTime.Now` ตรง ๆ ใน logic → inject `TimeProvider` (.NET 8) หรือ `IClock` เพื่อให้ test ได้
- ตั้งชื่อ test ให้อ่านแล้วรู้เรื่อง เช่น `Activate_WhenPolicyIsCancelled_ShouldThrowInvalidStateTransition`
- ใช้รูปแบบ **Arrange / Act / Assert**

ตัวอย่างที่คาดหวัง:
```csharp
public class PolicyStateTransitionTests
{
    [Theory]
    [InlineData(PolicyStatus.Draft,     PolicyStatus.Active,    true)]
    [InlineData(PolicyStatus.Draft,     PolicyStatus.Cancelled, true)]
    [InlineData(PolicyStatus.Active,    PolicyStatus.Cancelled, true)]
    [InlineData(PolicyStatus.Cancelled, PolicyStatus.Active,    false)]
    [InlineData(PolicyStatus.Expired,   PolicyStatus.Active,    false)]
    public void CanTransition_ReturnsExpectedResult(
        PolicyStatus from, PolicyStatus to, bool expected)
    {
        // Arrange
        var policy = PolicyBuilder.Default().WithStatus(from).Build();

        // Act
        var result = policy.CanTransitionTo(to);

        // Assert
        result.Should().Be(expected);
    }
}
```

### 8.2 Frontend (Required)
- **Jest หรือ Vitest** + **React Testing Library**
- อย่างน้อย:
  - [ ] Customer form: แสดง validation error เมื่อกรอกไม่ถูก, submit เรียก API ด้วย payload ถูกต้อง
  - [ ] Policy action buttons: แสดงปุ่ม Activate/Cancel ตาม status
  - [ ] Utility function (เช่น format เงินบาท, mask nationalId) 
  - [ ] Mock API ด้วย **MSW** หรือ mock fetch
- ทดสอบ behavior ผ่าน `getByRole` / `getByLabelText` ไม่ใช่ test implementation detail

### 8.3 Go (Bonus)
- Table-driven tests + `httptest` สำหรับ Gin handler

---

## 9. Docker (Required)

- `backend/Dockerfile` และ `frontend/Dockerfile` แบบ **multi-stage build**, รันด้วย non-root user
- `docker-compose.yml` ที่รันทั้งระบบได้ด้วยคำสั่งเดียว:
  ```bash
  cp .env.example .env
  docker compose up --build
  # Frontend  → http://localhost:3000
  # API       → http://localhost:8080/swagger
  ```
- Database มี healthcheck และ API รอ DB พร้อมก่อน start (`depends_on: condition: service_healthy`)
- มี `.env.example` (ไม่มีค่า secret จริง) และ `.dockerignore`

---

## 10. CI/CD — GitLab CI (Required)

ต้องมี `.gitlab-ci.yml` ที่ root โดยมีอย่างน้อย stage: **lint → test → build → package**
(ถ้าใช้ GitHub ให้ทำ GitHub Actions ที่เทียบเท่าได้ แต่ GitLab ได้คะแนนเต็ม)

ข้อกำหนด:
- Pipeline รันทุก Merge Request และ push เข้า `main`
- Job ของแต่ละส่วนรันเฉพาะเมื่อไฟล์ส่วนนั้นเปลี่ยน (`rules: changes`) — monorepo friendly
- รายงาน **JUnit test report** และ **coverage** ให้ GitLab แสดงใน MR
- Pipeline **fail** ถ้า test fail หรือ coverage ต่ำกว่าเกณฑ์
- Build/push Docker image ไป **GitLab Container Registry** เฉพาะ `main` (tag = `$CI_COMMIT_SHORT_SHA` และ `latest`)
- Deploy stage (Level 3) เป็น `when: manual`
- ใช้ cache สำหรับ NuGet / npm / Go modules

ตัวอย่างโครง (ผู้สมัครปรับใช้ได้ ไม่จำเป็นต้องเหมือนเป๊ะ):

```yaml
stages: [lint, test, build, package, deploy]

variables:
  DOTNET_CLI_TELEMETRY_OPTOUT: "1"
  NUGET_PACKAGES: "$CI_PROJECT_DIR/.nuget/packages"

workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

.backend_rules: &backend_rules
  rules:
    - changes: [backend/**/*, .gitlab-ci.yml]

.frontend_rules: &frontend_rules
  rules:
    - changes: [frontend/**/*, .gitlab-ci.yml]

# ---------- LINT ----------
backend:lint:
  stage: lint
  image: mcr.microsoft.com/dotnet/sdk:8.0
  <<: *backend_rules
  script:
    - cd backend
    - dotnet format --verify-no-changes

frontend:lint:
  stage: lint
  image: node:20-alpine
  <<: *frontend_rules
  cache:
    key: { files: [frontend/package-lock.json] }
    paths: [frontend/.npm]
  script:
    - cd frontend
    - npm ci --cache .npm --prefer-offline
    - npm run lint
    - npx tsc --noEmit

# ---------- TEST ----------
backend:test:
  stage: test
  image: mcr.microsoft.com/dotnet/sdk:8.0
  <<: *backend_rules
  cache:
    key: { files: [backend/**/*.csproj] }
    paths: [.nuget/packages]
  script:
    - cd backend
    - dotnet test tests/PolicyHub.UnitTests
        --logger "junit;LogFilePath=$CI_PROJECT_DIR/test-results/backend.xml"
        /p:CollectCoverage=true
        /p:CoverletOutputFormat=cobertura
        /p:CoverletOutput=$CI_PROJECT_DIR/coverage/
        /p:Threshold=70 /p:ThresholdType=line
        /p:Include="[PolicyHub.Domain]*,[PolicyHub.Application]*"
  coverage: '/Total\s*\|\s*(\d+(?:\.\d+)?)%/'
  artifacts:
    when: always
    reports:
      junit: test-results/backend.xml
      coverage_report:
        coverage_format: cobertura
        path: coverage/coverage.cobertura.xml

frontend:test:
  stage: test
  image: node:20-alpine
  <<: *frontend_rules
  cache:
    key: { files: [frontend/package-lock.json] }
    paths: [frontend/.npm]
  script:
    - cd frontend
    - npm ci --cache .npm --prefer-offline
    - npm run test:ci   # jest --ci --coverage --reporters=default --reporters=jest-junit
  coverage: '/All files[^|]*\|[^|]*\s+([\d\.]+)/'
  artifacts:
    when: always
    reports:
      junit: frontend/junit.xml
      coverage_report:
        coverage_format: cobertura
        path: frontend/coverage/cobertura-coverage.xml

# ---------- BUILD ----------
backend:build:
  stage: build
  image: mcr.microsoft.com/dotnet/sdk:8.0
  <<: *backend_rules
  script:
    - cd backend
    - dotnet publish src/PolicyHub.Api -c Release -o out

frontend:build:
  stage: build
  image: node:20-alpine
  <<: *frontend_rules
  script:
    - cd frontend
    - npm ci
    - npm run build

# ---------- PACKAGE (main only) ----------
.docker_job: &docker_job
  stage: package
  image: docker:24
  services: [docker:24-dind]
  before_script:
    - echo "$CI_REGISTRY_PASSWORD" | docker login -u "$CI_REGISTRY_USER" --password-stdin "$CI_REGISTRY"
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

package:api:
  <<: *docker_job
  script:
    - docker build -t $CI_REGISTRY_IMAGE/api:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/api:latest backend
    - docker push --all-tags $CI_REGISTRY_IMAGE/api

package:web:
  <<: *docker_job
  script:
    - docker build -t $CI_REGISTRY_IMAGE/web:$CI_COMMIT_SHORT_SHA -t $CI_REGISTRY_IMAGE/web:latest frontend
    - docker push --all-tags $CI_REGISTRY_IMAGE/web

# ---------- DEPLOY (Bonus) ----------
deploy:staging:
  stage: deploy
  image: bitnami/kubectl:latest
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: manual
  script:
    - kubectl set image deployment/policyhub-api api=$CI_REGISTRY_IMAGE/api:$CI_COMMIT_SHORT_SHA -n staging
    - kubectl rollout status deployment/policyhub-api -n staging --timeout=120s
```

> หมายเหตุ: `--logger junit` ต้องติดตั้ง package `JunitXml.TestLogger` และ `/p:CollectCoverage` ต้องใช้ `coverlet.msbuild` ใน test project

---

## 11. Bonus (Level 3) — ตรงกับ Nice-to-have

| # | งาน | รายละเอียด |
|---|---|---|
| B1 | **Go/Gin Batch Service** | service `batch/` ที่ทุกวัน 00:05 (cron หรือ ticker) เปลี่ยน Policy ที่ `Active` และ `endDate < today` เป็น `Expired` แบบ **batch ละ 500 rows** ใน transaction, idempotent, มี endpoint `POST /jobs/expire-policies` (trigger manual), `GET /health`, และ unit test |
| B2 | **Batch Import** | `POST /api/v1/customers/import` รับไฟล์ CSV (≥ 10,000 rows) validate ทีละแถว คืนรายงาน success/failed พร้อมเหตุผล — ห้าม load ทั้งไฟล์ลง memory ทีเดียว |
| B3 | **SvelteKit** | ทำหน้า Policy List + Detail ด้วย SvelteKit (ใช้ `load` function ฝั่ง server) |
| B4 | **Kubernetes** | `k8s/` มี Deployment, Service, ConfigMap, Secret (ค่า placeholder), Ingress, readiness/liveness probe ชี้ `/health` |
| B5 | **รองรับ 2 DB** | สลับ PostgreSQL ↔ SQL Server ได้ด้วย config `Database__Provider` (แยก migrations assembly) |
| B6 | **E2E Test** | Playwright 1–2 flow หลัก (create customer → create policy → activate) รันใน CI |
| B7 | **Audit Log** | บันทึกว่าใครเปลี่ยน status ของ policy เมื่อไหร่ (ผ่าน EF `SaveChanges` interceptor) |

---

## 12. Guideline ในการทำ (แนะนำลำดับ)

### Phase 0 — Setup (≈ 1 ชม.)
1. สร้าง repo โครงสร้าง monorepo:
   ```
   policyhub/
   ├── backend/
   ├── frontend/
   ├── batch/            # (bonus) Go/Gin
   ├── k8s/              # (bonus)
   ├── docker-compose.yml
   ├── .gitlab-ci.yml
   ├── .env.example
   ├── README.md
   ├── SECURITY.md
   └── docs/decisions.md # บันทึกเหตุผลการออกแบบ (ADR แบบสั้น)
   ```
2. ตั้ง `.gitignore`, `.editorconfig`, branch `main` ป้องกันไว้ ทำงานผ่าน feature branch

### Phase 1 — Domain + Unit Test ก่อน (≈ 2 ชม.)
1. เขียน entity `Customer`, `Policy`, enum และ business rules ใน `Domain`
2. เขียน unit test ของ rules ทั้งหมดใน §8.1 **ก่อนหรือพร้อมกับ** code (TDD ยิ่งดี)
3. Domain ห้ามอ้างอิง EF Core หรือ ASP.NET

### Phase 2 — Persistence (≈ 1.5 ชม.)
1. `DbContext` + Fluent configuration + index + query filter
2. สร้าง migration แรก, seed data
3. รัน DB ผ่าน `docker compose up db` ระหว่าง dev

### Phase 3 — API (≈ 2.5 ชม.)
1. Service layer + DTO + validator
2. Controller/endpoint ตาม §4, pagination, filter
3. Exception middleware → ProblemDetails, Swagger, health check, CORS
4. Unit test service โดย mock repository / ใช้ EF InMemory หรือ SQLite เฉพาะ test ที่เหมาะสม

### Phase 4 — Frontend (≈ 3 ชม.)
1. Typed API client (สร้างเองหรือ generate จาก OpenAPI)
2. หน้า list/form/detail ตาม §5
3. Component test ด้วย RTL + MSW

### Phase 5 — Docker + CI/CD (≈ 1.5 ชม.)
1. Multi-stage Dockerfile + compose ให้รันคำสั่งเดียวผ่าน
2. `.gitlab-ci.yml` ตาม §10 — **ต้องมี pipeline ที่เขียวอย่างน้อย 1 ครั้ง** (แนบลิงก์หรือ screenshot)

### Phase 6 — Polish (≈ 1 ชม.)
1. README, SECURITY.md, decisions.md
2. ไล่ checklist §14 ก่อนส่ง

### Git Workflow ที่คาดหวัง
- ใช้ **feature branch + Merge Request** (อย่างน้อย 3 MR) แม้จะทำคนเดียว — แสดงว่าคุ้นกับ flow ทีม
- Commit message แบบ **Conventional Commits**:
  ```
  feat(policy): add activate endpoint
  fix(customer): reject duplicate national id
  test(domain): cover policy state transitions
  ci: add coverage report to gitlab pipeline
  ```
- Commit เล็ก ๆ ทำทีละเรื่อง — **ห้าม** commit เดียวทั้งโปรเจกต์
- ห้าม commit `bin/`, `obj/`, `node_modules/`, `.env`

### Clean Code Guideline
- ชื่อสื่อความหมาย, function ทำอย่างเดียว, ไม่มี magic number (ใช้ constant เช่น `MaxCoverageYearsLife = 30`)
- Controller บาง — logic อยู่ใน service/domain
- Async ตลอดสาย + ส่ง `CancellationToken`
- ไม่ swallow exception เงียบ ๆ
- ใช้ `decimal` กับเงิน ห้ามใช้ `double`
- Frontend: แยก component / hooks / api client, ไม่มี `any` ถ้าไม่จำเป็น

---

## 13. README ต้องมี

1. วิธีรัน (docker compose) และวิธีรันแบบ local dev
2. วิธีรัน test + ดู coverage
3. ภาพรวมสถาปัตยกรรม (diagram ง่าย ๆ ก็ได้)
4. Seed users / credentials สำหรับทดสอบ (ถ้าทำ Level 2)
5. Trade-off ที่เลือก, สิ่งที่ยังไม่ได้ทำ และถ้ามีเวลาเพิ่มจะทำอะไร
6. ลิงก์ pipeline ที่ผ่าน
7. ระบุว่าใช้ AI tool ช่วยในส่วนไหน (อนุญาตให้ใช้ แต่ต้องอธิบาย code ทุกบรรทัดได้ในรอบสัมภาษณ์)

---

## 14. Submission Checklist

- [ ] `docker compose up --build` แล้วใช้งานได้ทันทีบนเครื่องใหม่
- [ ] CRUD Customer + Policy ครบทั้ง API และ UI
- [ ] Business rules ทั้งหมดใน §3.3 ถูกบังคับที่ backend
- [ ] Backend unit test coverage ≥ 70% (Domain + Application)
- [ ] Frontend มี component test
- [ ] `.gitlab-ci.yml` มี lint/test/build/package และรันผ่าน
- [ ] ไม่มี secret ใน repo / git history
- [ ] README + SECURITY.md ครบ
- [ ] Git history สะอาด มี MR

---

## 15. เกณฑ์ให้คะแนน (สำหรับผู้สัมภาษณ์)

| หมวด | คะแนน | สิ่งที่ดู | Map กับ JD |
|---|---|---|---|
| Backend (.NET + EF Core) | 20 | layering, EF config, migration, query efficiency, error handling | Must 3, 4 / Resp 1, 2 |
| Database design | 10 | schema, index, constraint, decimal, soft delete, concurrency | Must 5 / Resp 3 |
| Frontend (Next.js) | 15 | UX state, form validation, SSR/CSR rationale, component structure | Must 2 / Nice 6 |
| Business rules ถูกต้อง | 10 | state machine, validation ครบ | Resp 1 |
| Unit Test | 15 | coverage, คุณภาพ test (edge case, naming, ไม่เปราะ) | Must 7 / Resp 4 |
| Security | 10 | ตาม §7, SECURITY.md | Must 8 |
| Docker + CI/CD | 10 | multi-stage, compose, pipeline ผ่าน, report | Nice 3, 4 / Resp 6 |
| Git & Clean Code | 10 | commit history, MR, readability, README | Must 6, 7 / Resp 5 |
| **รวม** | **100** | | |
| Bonus | +5 ต่อข้อ (สูงสุด +20) | B1–B7 | Nice 1, 2, 3, 5, 7 |

**เกณฑ์:**
- ≥ 75 → ผ่าน ไปรอบ Technical Interview
- 60–74 → พิจารณาตามระดับ (อาจเหมาะ Mid มากกว่า Senior)
- < 60 หรือรันไม่ขึ้น → ไม่ผ่าน

**Red flags:** รันไม่ได้ตาม README, logic อยู่ใน controller ทั้งหมด, test แค่ `Assert.True(true)`, SQL string concat, commit secret, commit เดียวทั้งโปรเจกต์

---

## 16. คำถามต่อยอดในรอบสัมภาษณ์ (Code Review Session ~45 นาที)

1. ถ้าตาราง policy มี 50 ล้าน rows หน้า list จะช้าตรงไหน แก้อย่างไร (offset vs keyset pagination, index)
2. Policy number generator ของคุณปลอดภัยเมื่อมี API หลาย instance ไหม (race condition, sequence, unique constraint + retry)
3. ถ้าต้อง cancel policy แล้วต้องส่ง event ไประบบบัญชี จะทำให้ไม่หายอย่างไร (Outbox pattern)
4. Batch expire policy ถ้า job ตายกลางทาง แล้วรันใหม่ ผลจะเป็นยังไง (idempotency)
5. ทำไมเลือก SSR หน้านี้ และ CSR หน้านั้น / cache ของ Next.js มีผลอะไร
6. เพิ่ม feature "แก้ไข policy ที่ Active แล้ว (endorsement)" จะออกแบบ schema และ test อย่างไร
7. ให้ live-code: เพิ่ม rule ใหม่ "Motor policy ต้องมีทะเบียนรถ" พร้อม test ภายใน 15 นาที
