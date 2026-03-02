We want to clean up and consilidate documentation to make it easy to understand and develop feartures in modular and layered way.

We want to ensure that only necessary context is provided to LLM engine for each coding request and also that only necessary and limited and module bounded files are created or updated by LLMs.

We also want to make sure that common code is written in shared folders (e.g. database access, email service) but application specific code is written in their feature modules thus keeping the feature bountries intact.

Based on this information, review current documentation in Docs directly, especially 00-product and   00-llm-context folders and suggest how should we improve on organization of this documentation.

Ideally, we can move use-cases into module specific files inside '00-product/use-cases' folder so that it is easy to keep track of what is being built, how much has been built and later on when it is time to improve, it is easy to enhance with limited context.

Create a plan and suggest how can we make it better and consice.