#! /bin/bash

echo "Tagging release"
# tag the release. 
./tag-release.sh
if [ $? -ne 0 ]; then
    echo "Error: Failed to tag release"
    exit 1
fi

echo "Committing and pushing current(main) branch to git"
./cm.sh
if [ $? -ne 0 ]; then
    echo "Error: Failed to commit and push"
    exit 1
fi


echo "Merging main into release"
git checkout release
git merge main -m "updated branch with latest main"
if [ $? -ne 0 ]; then
    echo "Error: Failed to merge main into release"
    exit 1
fi

echo "Committing files to git"
# Check if there are any changes to commit
if ! git diff-index --quiet HEAD --; then
git commit -m "updated branch with latest main"
if [ $? -ne 0 ]; then
    echo "Error: Failed to commit files to git"
    exit 1
fi
else
    echo "No changes to commit"
fi

echo "Pushing files to git"
git push 
if [ $? -ne 0 ]; then
    echo "Error: Failed to push files to git"
    exit 1
fi

echo "Done"

# Get user input for going back to main
# read -p "Do you want to go back to main? (Y/n): " goback
# if [ "$goback" = "y" -o "$goback" = "Y" -o "$goback" = "" ]; then
#     git checkout main
# fi

 git checkout main

echo "changed back to main"