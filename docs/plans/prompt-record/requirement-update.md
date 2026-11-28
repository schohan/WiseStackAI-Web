# Requirement update prompt

Review and update requirements and other documents in docs folder based on these changes:

User will discover the right model for their use cases in layers i.e. with limited input, they get an answer but as they add more data , they get better results.

Model selection should be based on scenarios. Users would care about their scenarios as they map to their application needs.

Presets should be mapped to scenarios with an option for user to add more filteres. Remove 'Compliance Requirements' and 'Deployment Constraints', 'Compliance Requirements', and 'Budget Constraints' from filters.
User can select models (model selection) i.e. add to scenario based presets so that evaluations can be executed on those selected models. If no models are selected, user should have options to run evaluations on all matching models to scenario based presets.

After evaluations are executed, user would take the recommendations and select models to their list of final models for each scenario/preset. 

User can then select which of the selected evaluations are to be watched for drift and against newly released models that match the scenario so that user can reduce token cost for their application without losing anything on other metrics. These are the ones that would be exectued by background job using a set schedule.

----


