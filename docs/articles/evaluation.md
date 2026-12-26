# Find out how good a model is

![Your own questions on one side and the models that take the test on the other](../pictures/evaluation.webp)

**Evaluate** has five parts.

- **Leaderboards** shows the results gathered for official benchmarks.
- **Blind comparison** asks two models the same question and hides their names until you choose.
- **Your questions** puts questions of your own to several models at once, at Hugging Face or on this computer. Write them, or take them from a dataset or a file. An answer is right when it has certain words, is exactly right, ends in the right number, fits a pattern, or when another model says so. You can read every answer and mark it again by hand.
- **Run tests** starts the benchmarks of lighteval, as a job or on this computer.
- **Score texts** compares answers you already have with the ones that were wanted: BLEU, chrF, ROUGE, WER and CER for texts, accuracy and F1 for labels, and errors and agreement for numbers.

"Likely between" shows how far a share can be trusted. Ten questions tell you little: 8 right of 10 means somewhere between 49 and 94 of 100.

# Follow what a model learns

**Train**, then **Curves**, reads Trackio, Hugging Face's tracker. Open a Space of yours or the address Trackio shows on this computer. Up to four runs are drawn over each other, and new values appear by themselves. Your token is only sent to Spaces that belong to you or your organizations.
