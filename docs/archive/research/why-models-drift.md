Yes. Even if an LLM model version remains entirely static, it can still cause drift—often called behavioral drift or prompt drift—in results using a golden dataset. [1, 2]  
While a golden dataset is a fixed reference, the way the model interprets it can change due to environmental factors, upstream changes, or the inherent stochasticity of the model. [3]  
Here is why a fixed model can produce drifted results: 
1. Silent Model Provider Updates 
Even if you did not change the model version, API providers (like OpenAI or Anthropic) often apply silent updates to the underlying models behind fixed endpoint names. A study found that GPT-4's accuracy on the same tasks dropped significantly between March and June 2023 without any published changes. [3]  
2. Upstream Component Changes 
If your application uses a Retrieval-Augmented Generation (RAG) system, the golden dataset results can drift if the external data sources change. If the retriever fetches different context documents over time—or if the internal knowledge base is updated—the prompt fed to the "static" LLM changes, causing different output results. [4]  
3. Nondeterminism and Stochasticity 
LLMs are, by default, not entirely deterministic; even with temperature set to $0$, the same input can yield slightly different results over time, particularly in high-volume production environments where batching impacts output. [3, 5, 6, 7]  
4. Semantic Drift in Input 
If the golden dataset includes user-generated queries, those inputs might become less relevant over time (concept drift). For example, if a golden dataset contains questions about a specific product, and that product's documentation or user interaction style evolves, the model’s static answers might become less accurate. [8, 9]  
How to Detect This 

• Semantic Diffs: Use an LLM-as-a-judge to compare the semantic meaning of the output against the golden reference, rather than just exact string matching. 
• Track Distributions: Monitor the distribution of the golden dataset results over time to identify a "pattern of degradation" rather than just a single anomalous response. 
• Embedding Space Analysis: Track the embeddings of the outputs to see if they are moving away from the "golden" cluster, indicating a shift in behavior. [2, 10, 11, 12]  

AI responses may include mistakes.

[1] https://insightfinder.com/blog/model-drift-types-causes-detection/
[2] https://agenta.ai/blog/prompt-drift
[3] https://agenta.ai/blog/prompt-drift
[4] https://optimusai.ai/production-llm-90-days-and-how-to-prevent-it/
[5] https://cobusgreyling.substack.com/p/llm-drift-prompt-drift-and-cascading
[6] https://www.youtube.com/watch?v=6BFkLH-FSFA
[7] https://medium.com/@gwrx2005/deterministic-decoding-in-transformer-models-challenges-and-solutions-3ede45b3d039
[8] https://nexla.com/ai-infrastructure/data-drift/
[9] https://orq.ai/blog/model-vs-data-drift
[10] https://www.reddit.com/r/LLMDevs/comments/1ovtoax/how_are_you_all_catching_subtle_llm_regressions/
[11] https://docs.aws.amazon.com/prescriptive-guidance/latest/gen-ai-lifecycle-operational-excellence/prod-monitoring-drift.html
[12] https://insightfinder.com/blog/hidden-cost-llm-drift-detection/

