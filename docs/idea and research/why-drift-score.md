In the WiseStackAI architecture, **Impact Scoring** is a specialized domain logic function used to evaluate how changes in a model or provider (drift) specifically affect a user's unique requirements.

While a standard "drift event" might simply note that a model’s pricing changed or a new version was released, Impact Scoring analyzes that change through the lens of a user’s **Preset** to determine if the change is negligible or critical for their specific application.

### How Impact Scoring Works

The process is a "pure" logic function within the Domain Layer that follows these steps:

1. **Detection**: The infrastructure layer compares the current model/provider catalog against a **Baseline Snapshot** (a saved state of the model's traits at the time the user deployed it) to identify a "drift diff".
2. **Contextualization**: This "diff" is passed to the Impact Scoring function along with the user’s **Preset**—which contains their specific filters, policies, and drift thresholds.
3. **Calculation**: The system evaluates the change against the preset's constraints. For example, a 10% price increase might be "Low" severity for a high-margin reasoning task but "Critical" for a high-volume summarization task.

### Key Components of an Impact Score

According to the architecture, an Impact Score produces structured data that answers the question, "Does this change matter for *this* customer?":

* **Severity Levels**: Assigns a rating of **LOW, MEDIUM, HIGH, or CRITICAL** based on violated constraints.
* **Estimated Cost Impact**: Quantifies how the drift will specifically change the user's monthly spend.
* **Violated Constraints**: Identifies exactly which policy or SLA (Service Level Agreement) is now at risk (e.g., a model's latency now exceeds the user's "Performance" threshold).
* **Actionable Recommendations**: Suggests the next steps, such as "Notify," "Suggest alternative model," or "Simulate new version".

### Why It Matters for Differentiation

Impact Scoring differentiates WiseStackAI from competitors who only provide general market data. Instead of just alerting a user that "GPT-4o was updated," Impact Scoring tells the user: *"This update has a HIGH severity impact for your 'Legal Extract' preset because latency has increased by 15%, violating your SLA. We recommend migrating to Model X"*.