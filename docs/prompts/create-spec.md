# Specification Creation Prompts




## Repeat these Steps

1. Start with a simple high level description of the business and get the AI to generate a specification for the business.

2. Iterate on the specification by asking the AI to generate a specification for the missing use cases or remove the unnecessary use cases.


Example:

For AIStackPilot:

1. Created original requirements documents

```prompt
Prompt goes here
```

2. Enhanced the requirements documents


```prompt
Create new user flows and update the @requirements.md requirements to reflect these reequirements:

Basic Flows (Free with limited filters and fixed credits per month)
1. Allow users to input their needs using a single text field in free form text like asking questions to an LLM. User should be able to ask questions using voice also. This should eventually get translated into structured input that maps to constraints like budget, use caase(summarization, RAG, image/video proccessing, etc). 

2. User should be able to adjust filters at any time 

Advance Flow (paid with all filters, sample documents and evaluation golden datasets. fixed credits with easy reload)
3. User should be optionally able to upload sample documents, golden dataset for actual evaluation at any given time.
4. An MCP integration that provides ability to run tests using tools like Slack or API for custom clients. 

RESULTS;
1. Results are displayed to user in a tabular format that can be exported to various formats including csv, json
2. Results contain score of best match (a calculated field) along with info about the service, models, their benchmark scrores, their feedback on the internet, etc. 
3. User can ask questions in a free form text (RAG) on produced results.
```


## Added these features

```prompt
Update requirements and add these new features :

1. Paid users can save multiple configurations (filter settings, uploaded documents, and golden datasets ) for their needs and system will proactively keep track of better suited options for them and inform them.  
```

## Home Page Value Proposition

```prompt
Update home page with the value proposition of the product using newly updaded requirements documents. 
Our customers are technical users who want to find the best AI service and model for their use case without setting up infrastructure to do these tests on their own.

Ensure that:
1. Each feature is mentioned clearly to the user.
2. Each feature is mentioned in a way that it is easy for the user to understand.
3. Each feature is mentioned in a way that it is easy for the user to use.
4. Use placeholder for images and screen capture videos when necessary.
5. Create as many sections as necessary to make the document easy to read.
```