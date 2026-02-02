# AI Stack Pilot

## Table of Contents
- [Use Cases](#use-cases)
  - [Problem](#problem)
  - [User Flow Steps](#user-flow-steps)
  - [Key Decision Points](#key-decision-points)
- [Use Cases (Detailed)](#use-cases-detailed)
  - [User Flow Steps (Detailed)](#user-flow-steps-detailed)
  - [Mermaid Flowchart](#mermaid-flowchart)
  - [Notes for Implementation](#notes-for-implementation)
- [Developer Tasks](#developer-tasks)
  - [Epic: AI Service & Model Selection](#epic-ai-service--model-selection)
- [UI Prototype Specification](#ui-prototype-specification)
  - [Overview](#overview)
  - [Screen Map & States](#screen-map--states)
  - [Common Component States](#common-component-states)
  - [Visual Details & Tokens](#visual-details--tokens)
- [Requirements](#requirements)
  - [Platform Architecture Overview](#platform-architecture-overview)
  - [Functional Specification](#functional-specification)
  - [Technical Data Schema](#technical-data-schema)
  - [User Flow: The "Decision Journey"](#user-flow-the-decision-journey)
  - [Differentiation & Moat](#differentiation--moat)
- [Monetization](#monetization)
  - [Strategic Recommendation](#strategic-recommendation)
- [Sample Landing Page Value Proposition Content](#sample-landing-page-value-proposition-content)
- [RAG Evaluation & Benchmarking](#rag-evaluation--benchmarking)

## Use Cases 

### Problem
Users want to select the best AI Service ( Gemini/OpenAI/Together, etc) and models for their use cases to save time and money.

### User Flow Steps
1. **Define Objective & Constraints**: The user enters the platform and defines their use case (e.g., RAG, Code Generation, Chatbot). They input hard constraints such as Budget, Data Privacy (HIPAA/GDPR), and Required Latency.
2. **Input Volume Metrics**: The user specifies expected traffic (e.g., 50k tokens/day) to allow the engine to calculate Total Cost of Ownership (TCO).
3. **Discovery & Filtering**: The system filters a global registry of models (OpenAI, Gemini, Llama, etc.) based on the user's constraints, removing services that don't meet compliance or latency requirements.
4. **Performance Comparison**: The user views a side-by-side matrix of compatible models, comparing Price per 1k tokens, Context Window, and Public Benchmarks (MMLU/HumanEval).
5. **Simulation & Recommendation**: The engine runs a "Best Fit" simulation. It recommends a "Top Tier" (Performance), "Budget" (Efficiency), and "Balanced" option.
6. **Provider Selection**: The user selects a provider (e.g., Together AI for Llama or Google Vertex for Gemini).
7. **Export Specification Report**: The flow ends with the system generating a comprehensive specification report (PDF/JSON) detailing *what* should be provisioned, including model weights, recommended hardware, and expected performance scores. It does *not* generate executable code or provision infrastructure.

```mermaid
graph TD
    A([User Entry: Define Use Case]) --> B[Input Constraints<br/>Budget, Privacy, Region]
    B --> C[Specify Traffic Volume<br/>Tokens/Day, Concurrent Users]
    C --> D{Filter Model Registry}
    
    D -->|Compliance Match| E[Compare Performance Matrix]
    D -->|No Match| F[Alert: Adjust Constraints]
    F --> B
    
    E --> G[Run TCO Simulation]
    G --> H{Recommendation Engine}
    
    H -->|Performance| I[Top-Tier Model<br/>e.g. GPT-4o]
    H -->|Cost| J[Efficiency Model<br/>e.g. Llama-3-8B]
    H -->|Balanced| K[Value Model<br/>e.g. Claude 3.5 Haiku]
    
    I --> L[Select Provider & Model]
    J --> L
    K --> L
    
    L --> M[Generate Spec Report<br/>Score, Specs, BOM]
    M --> N([End: Decision Data])
```

### Key Decision Points
- **Privacy Guardrail**: If the user requires "On-Premise" or "Zero Data Retention," the system automatically prunes public APIs like standard OpenAI and moves the flow toward Azure OpenAI (Enterprise) or Self-Hosted Ollama.
- **Cost vs. Latency**: If the user’s traffic volume makes API costs prohibitive, the flow branches to suggest Serverless GPU providers (like Replicate or Modal) instead of token-based APIs

---



## Use Cases (Detailed)
*Below are user flow steps and a Mermaid diagram for the AI Service & Model Selection feature — specifically designed for users who want to choose the best AI service (e.g., Gemini, OpenAI, Together) and the most appropriate model for their use case.*

### User Flow Steps (Detailed)

#### 1. Input & Discovery (Tiered)
*   **Basic Flow (Free)**
    *   **Natural Language Entry**: Users input needs via a single free-form text field (e.g., "I need a cheap model for summarization") or Voice input.
    *   **Auto-Structuring**: The system uses an LLM to translate this into structured constraints (Budget, Use Case, Latency).
    *   **Filter Adjustment**: Users can manually adjust the inferred filters at any time.
    *   **Limits**: Fixed number of "Decision Credits" per month.
*   **Advanced Flow (Paid)**
    *   **Upload Context**: Option to upload sample documents or a "Golden Dataset" for grounded evaluation.
    *   **MCP Integration**: Ability to trigger the evaluation via external tools (Slack, API, IDE).
    *   **Unlimited Filters**: Access to deep filters (Privacy compliance, Region-specific routing).
    *   **Easy Reload**: Quick top-up of credits.
    *   **Saved Configurations**: Save multiple named configurations (filter settings, uploaded documents, golden datasets) for rapid reuse.
    *   **Proactive Intelligence**: The system continuously monitors for better-suited models based on saved configurations and notifies the user of improvements.

#### 2. System Processing
*   **Match & Score**: Filter global registry based on inferred constraints.
*   **Tier Analysis**: Compare Cloud vs Self-Hosted vs Serverless costs.
*   **Best Match Calculation**: Compute a "Best Fit Score" based on user priorities.

#### 3. Results & Interaction
*   **Tabular Display**: Results presented in a detailed, sortable table.
*   **Export Options**: Export result matrix to CSV or JSON.
*   **Rich Metadata**:
    *   **Best Match Score**: Calculated proprietary field.
    *   **Benchmarks**: MMLU, HumanEval, etc.
    *   **Sentiment**: Aggregated feedback from internet/social signals.
*   **RAG on Results**: User can ask follow-up questions in free text (e.g., "Which of these is better for Python coding?") to query the results set.

#### End

### Mermaid Flowchart
```mermaid
flowchart TD
  A[Start: Service & Model Selection Page] --> B[Select Use Case]
  B --> C[Define Priorities]
  C --> D[Input Constraints]
  D --> E[System Filters Models]
  E --> F[Compare Services for Each Model]
  F --> G[Score & Rank Service+Model Combos]
  G --> H[Display Recommendations]
  H --> I[User Refines Filters?]
  I -->|Yes| C
  I -->|No| J[User Chooses Recommendation]
  J --> K[Show Detailed Model Page]
  K --> L[User Feedback Submission]
  L --> M[End]
```

### Notes for Implementation
**Inputs (User)**
*   Use case
*   Score priorities (quality, cost, latency)
*   Budget
*   Deployment & hosting preferences

**Outputs**
*   Ranked list of service+model
*   Cost estimate
*   Reasoning explanation
*   Link to detailed view

**Important UX Guidelines**
*   Keep filtering interactive — allow incremental refinement.
*   Show why each recommendation was chosen (weights and scoring).
*   Provide quick links to pricing on service pages (OpenAI, Google, Together, etc.).

## Developer Tasks
*Below is a developer task breakdown suitable for use in Jira (issues → epics → features → sub-tasks) for implementing the AI Service & Model Selection feature.*

### Epic: AI Service & Model Selection
**Epic Summary:**
Build an interface and backend service that allows users to input AI use cases and constraints, and receive ranked recommendations of AI service + model combinations with rationale, cost, and performance estimates.

**Epic Acceptance Criteria**
*   Users can input use case, constraints, and priorities.
*   System returns a ranked list of service + model pairs.
*   Recommendations include cost, performance metrics, and justification.
*   Users can refine filters, save recommendations, and view detailed model pages.

#### Feature 1 — UI: Service & Model Selection Form
*   **Feature Summary:** Create the interactive UI where users define their use case, priorities, and constraints.
*   **Tasks / Sub-Tasks**
    *   UI Wireframes & Specs
    *   Form Implementation (Dropdowns, Sliders, Toggles)
    *   Form State Management (Redux/Context)
    *   Client-Side Validation
    *   API Integration for Search
    *   Error & Edge Case UI
*   **Done Criteria**: All UI components implemented, validated, and tested.

#### Feature 2 — Backend: Recommendation Service API
*   **Feature Summary:** Build the backend logic that processes user input and returns ranked service + model recommendations.
*   **Tasks / Sub-Tasks**
    *   API Contract / OpenAPI
    *   Input Normalization
    *   Model Filtering Logic
    *   Scoring Engine (Weighted scoring, cost calc)
    *   Service Comparison Logic
    *   Recommendation Response Builder
    *   Testing & Mock Data
    *   Performance & Caching
*   **Done Criteria**: API returns valid responses, ranking logic validated.

#### Feature 3 — Data Layer & Ingestion
*   **Feature Summary:** Prepare and maintain the structured data repository that holds models, benchmarks, services, and hardware specs.
*   **Tasks / Sub-Tasks**
    *   Database Schema Design (Models, Services, Benchmarks, Hardware)
    *   ETL / Ingestion Pipelines
    *   Versioning Strategy
    *   Data Quality Checks
    *   Automation Schedules
*   **Done Criteria**: Database seeded, pipes running.

#### Feature 4 — Cost Analysis Engine
*   **Feature Summary:** Compute cost for cloud vs self-host scenarios and integrate with recommendations.
*   **Tasks / Sub-Tasks**
    *   Cost Model Definitions (Cloud API connectors, Local costs)
    *   Cost Calculator Logic
    *   API Integration
    *   Unit Tests
*   **Done Criteria**: Cost estimates accurate, API exposed.

#### Feature 5 — Recommendation Display & UX
*   **Feature Summary:** Design and implement the recommendations list and detail view.
*   **Tasks / Sub-Tasks**
    *   Recommendation Card UI
    *   Sorting & Filtering
    *   Detail Panel / Modal
    *   Save / Export Option
    *   Feedback Option
    *   Analytics Logging
*   **Done Criteria**: UI live, save/export working.

#### Feature 6 — Refinement Loop & UX Improvements
*   **Feature Summary:** Allow users to refine their inputs and re-run recommendations without friction.
*   **Tasks / Sub-Tasks**
    *   Retain State Between Runs
    *   Pre-Fill Based on Past Activity
    *   Refine Filter Panel UI
    *   User Feedback to Scoring
*   **Done Criteria**: Fluid refinement, feedback captured.

#### Feature 7 — Infrastructure & DevOps
*   **Feature Summary:** Ensure scalability, deployment, and environment management.
*   **Tasks / Sub-Tasks**
    *   CI/CD Pipeline
    *   Staging Environment
    *   Monitoring & Alerts
    *   Documentation
*   **Done Criteria**: Pipelines deployable, monitoring live.

#### Feature 8 — Proactive Intelligence & Saved States (Paid)
*   **Feature Summary:** Enable paid users to save complex configurations and receive proactive alerts when better options become available.
*   **Tasks / Sub-Tasks**
    *   Configuration Management API (Save/Load/Delete)
    *   Background Monitoring Job
    *   Notification System (Email/In-App)
    *   State Persistence for Golden Datasets & Docs
*   **Done Criteria**: Users can save configs; system alerts users when new models beat their saved baselines.

### Cross-Team Work / Dependencies
| Team | Dependency | Notes |
| :--- | :--- | :--- |
| **Design** | UI specs | Needs finalized form & card designs |
| **Data** | Pricing, benchmarks | Must seed DB early |
| **Backend** | Cost API integrations | Prioritize early for ranking |
| **QA** | Test plans | Need mock data for early E2E tests |

### Sprint Planning Guidance
*   **Sprint 1**: UI wireframes, API contract, Seed database.
*   **Sprint 2**: Form UI + Recommendation API, Filtering & scoring logic.
*   **Sprint 3**: Recommendation display UI, Cost analysis integration.
*   **Sprint 4**: Save/export features, Feedback loop.
*   **Sprint 5**: Performance, caching, deployment.
*   **Sprint 6**: Proactive Intelligence (Background jobs, Alerts) & Saved Configs.

## UI Prototype Specification
*Detailed UI prototype specification for the AI Service & Model Selection feature.*

### Overview
This feature enables users to select an AI use case, define constraints and priorities, and receive ranked recommendations for AI service + model combos with cost, performance, and rationale.

### Screen Map & States
#### 1. Landing / Selection Page
*   **Purpose**: Capture user inputs for use case, constraints, and priorities.
*   **Elements**: Page Title, Use Case Input, Priority Toggles, Constraint Fields (Budget, Hosting, Hardware), CTA Button.
*   **States**: Default, Validation Error, Loading, Success, Empty.

#### 2. Recommendations List
*   **Purpose**: Show the ranked list of service + model suggestions.
*   **Elements**: List of Recommendation Cards, Sort dropdown, Filter sidebar.
*   **States**: Collapsed Card, Expanded Card, Hover.

#### 3. Recommendation Detail Panel
*   **Purpose**: Provide deep insights into one recommendation.
*   **Elements**: Model benchmark charts, Hosting cost compare table, Setup guide links, Share buttons.
*   **States**: Default, Collapsed, Loading.

#### 4. Refinement Flow & Saved Results
*   **Purpose**: Let users refine filters and store valuable results.
*   **Elements**: Refinement controls, Save Recommendation modal, Export Report option.

### Common Component States
*   **Buttons**: Default, Hover, Active, Disabled.
*   **Form Inputs**: Idle, Focus, Error, Success.
*   **Loaders & Feedback**: Skeleton UI, Inline spinners, Toast messages.

### Micro-Interaction Guidelines
*   Provide immediate feedback within ~200–300ms.
*   Keep animations subtle and purposeful.
*   **Key Interaction Points**: Input focus, Card hover, Screen transitions, Sorting feedback.

### Accessibility & Responsive Considerations
*   Focus styles for keyboard navigation.
*   Sufficient color contrast.
*   Responsive layouts (Stacked cards, collapsible sidebars).

### Prototype Flow (Text Version)
1.  Landing Page loads -> CTA disabled.
2.  User selects Use Case -> CTA enabled.
3.  User submits form -> Spinner -> List fetched.
4.  Results listed -> Hover/Expand cards.
5.  User sorts/filters -> List reshuffles.
6.  User saves/exports -> Toast confirmation.

### Visual Details & Tokens
*   **Colors**: Primary CTA (#005FCC), Error (#D32F2F), Success (#388E3C).
*   **Typography**: Title (24px Bold), Subtitle (18px Medium), Body (14px).
*   **Spacing**: Base unit 8px.

### Tools for Prototyping
Use Figma / Adobe XD to prototype screens with animated transitions and interactive states.

## Requirements
*Technical specification details the architecture and logic for "AI Compass".*

### Platform Architecture Overview
*   **Modular Knowledge Graph**: Treats models, hardware, and providers as interconnected nodes.
*   **Core Components**:
    *   **Ingestion Engine**: Scrapes documentation/repos.
    *   **Model Intelligence Graph**: Neo4j storing relationships.
    *   **Simulation Sandbox**: FinOps Engine for TCO.

### Functional Specification
#### A. Use-Case -> Model Recommendation Engine
*   **Input**: Natural language description.
*   **Logic**: Tag Extraction, Filtering, Ranking (Weighted scoring).
*   **Output**: Ranked list of 3 options.

#### B. Hosting & Hardware Comparison
*   Comparison of Cloud Serverless APIs vs. Managed GPU vs. Self-Hosted.

### Technical Data Schema
Unified Manifest Schema (JSON) containing `model_id`, `specs`, `benchmarks`, and `hosting_compatibility`.

### User Flow: The "Decision Journey"
1.  **Define Needs**: User selects task & priority.
2.  **Traffic Simulation**: User inputs volume.
3.  **Comparison View**: 3-column comparison (Cost/Provider).
4.  **Hardware Hook**: BOM generation if Self-Host.

### Differentiation & Moat
*   **Continuous Updates**: AI-in-the-loop updates.
*   **Commentary Ingestion**: RAG summarization of social sentiment.
*   **Vendor Neutrality**: Data-driven ranking.

## Monetization
Strategic monetization models.

### 1. The "Token" or Credit-Based Model
*   Sell "Decision Credits" for TCO simulations. ($49/report).

### 2. Affiliate & Lead Generation
*   Earn percentage of spend from Cloud/Hardware providers.

### 3. The "Snap-on" Professional Service
*   "Expert Review" ($500) and Custom Enterprise Benchmarking.

### 4. Freemium with "Pro" Data Layers
*   Free Tier: Basic recommendations.
*   Pro Tier: Real-world latency, Private rates, Advanced guides.

### Strategic Recommendation
**The "Consultant" Tier**: Build a White Label feature for fractional CTOs/Consultants ($199/mo).

## Sample Landing Page Value Proposition Content
*   **Hero**: "Stop Guessing Your AI Stack."
*   **Persona Switcher**: Paths for Founders vs Consultants.
*   **How it Works**: Input Constraints -> Simulation -> Roadmap.
*   **Anti-Subscription Pricing**: Emphasize one-time or episodic cost.
*   **Social Proof**: Logos and Testimonials.
*   **Technical Moat**: Free Tool Hook (e.g. Token Cost Calculator).

## RAG Evaluation & Benchmarking
"RAG Triad" framework: Context Relevance, Groundedness, Answer Relevance.

### 1. The Feature: "The RAG Optimizer"
A/B/n Experiment across the pipeline using a Golden Dataset.

### 2. Design: The Experiment Builder
Matrix View comparing Chunking, Embeddings, Retrieval (K), and Inference API.

### 3. High-Level Architecture for RAG Evaluation
Fan-out process with "LLM-as-a-Judge".

### 4. User Flow: The "RAG Sweep"
Upload -> Configure -> Run -> Analyze (Heatmap).

### 5. New Monetization Hook: "The RAG Audit"
Premium Reports for full sweeps and bottleneck identification.
