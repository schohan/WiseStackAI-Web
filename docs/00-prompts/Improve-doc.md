We want to clean up and consilidate documentation to make it easy to understand and develop feartures in modular and layered way.

We want to ensure that only necessary context is provided to LLM engine for each coding request and also that only necessary and limited and module bounded files are created or updated by LLMs.

We also want to make sure that common code is written in shared folders (e.g. database access, email service) but application specific code is written in their feature modules thus keeping the feature bountries intact.

Based on this information, review current documentation in Docs directly, especially 00-product and   00-llm-context folders and suggest how should we improve on organization of this documentation.

Product behavior is tracked in `docs/00-product/user-stories-by-module.md` (by module) and `docs/00-product/system-use-cases.md` (SYS-*). Module implementation status lives in `docs/03-modules/<module>/`.

Create a plan and suggest how can we make it better and consice.