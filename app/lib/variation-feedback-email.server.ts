/**
 * Variation Feedback Email Template & UI
 * 
 * Generates HTML for email and inline UI feedback prompts
 */

export type FeedbackButton = {
  label: "Works Great" | "So-so" | "Didn't Work";
  rating: "good" | "ok" | "bad";
  color: string;
};

/**
 * Generate HTML email for feedback request (3 days after save)
 */
export function generateFeedbackEmailHtml(
  feedbackId: string,
  productTitle: string,
  outputLanguage: string,
  productShopDomain: string,
): string {
  const appDomain = process.env.SHOPIFY_APP_URL || "https://your-app.example.com";
  const feedbackUrl = `${appDomain}/api/variation-feedback`;

  const buttons: FeedbackButton[] = [
    { label: "Works Great", rating: "good", color: "#22863a" },
    { label: "So-so", rating: "ok", color: "#f39c12" },
    { label: "Didn't Work", rating: "bad", color: "#d73a49" },
  ];

  const buttonHtml = buttons
    .map(
      (btn) => `
    <a href="${feedbackUrl}?feedbackId=${feedbackId}&rating=${btn.rating}" 
       style="
         display: inline-block;
         padding: 10px 20px;
         margin: 5px 5px 5px 0;  
         background-color: ${btn.color};
         color: white;
         text-decoration: none;
         border-radius: 4px;
         font-weight: bold;
       ">
      ${btn.label}
    </a>
  `,
    )
    .join("");

  return `
<!DOCTYPE html>
<html>
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.5; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
      <h2>Hi there! How did the generated content work out?</h2>
      
      <p>
        We generated a product description for <strong>"${productTitle}"</strong> a few days ago (${outputLanguage.toUpperCase()}).
      </p>
      
      <p>
        Did it help your sales? We'd love to know! Your feedback helps us improve the AI for you and other merchants.
      </p>
      
      <div style="text-align: center; margin: 30px 0;">
        <p><strong>How would you rate the generated content?</strong></p>
        ${buttonHtml}
      </div>
      
      <p style="font-size: 12px; color: #999; margin-top: 30px;">
        <em>
          This feedback helps us understand which content works best for your store.
          By sharing your experience, you're helping us improve AI Page Optimizer for everyone.
        </em>
      </p>
    </div>
  </body>
</html>
`;
}

/**
 * Generate inline feedback UI for dashboard or product page
 */
export function generateInlineFeedbackHtml(
  feedbackId: string,
  question: string = "How did this generated content work for you?",
): {
  html: string;
  buttons: FeedbackButton[];
} {
  const buttons: FeedbackButton[] = [
    { label: "Works Great", rating: "good", color: "#22863a" },
    { label: "So-so", rating: "ok", color: "#f39c12" },
    { label: "Didn't Work", rating: "bad", color: "#d73a49" },
  ];

  const buttonHtml = buttons
    .map(
      (btn) => `
    <button 
      data-feedback-id="${feedbackId}"
      data-rating="${btn.rating}"
      style="
        padding: 8px 16px;
        margin-right: 8px;
        background-color: ${btn.color};
        color: white;
        border: none;
        border-radius: 3px;
        cursor: pointer;
        font-weight: 500;
      "
      onclick="recordFeedback('${feedbackId}', '${btn.rating}')">
      ${btn.label}
    </button>
  `,
    )
    .join("");

  return {
    html: `
      <div style="background: #f5f5f5; padding: 15px; border-radius: 4px; margin: 15px 0;">
        <p style="margin: 0 0 10px 0; font-weight: 500;">${question}</p>
        <div>${buttonHtml}</div>
      </div>
    `,
    buttons,
  };
}

/**
 * Client-side function to submit feedback
 */
export const feedbackScript = `
async function recordFeedback(feedbackId, rating) {
  const formData = new FormData();
  formData.append('feedbackId', feedbackId);
  formData.append('rating', rating);
  
  try {
    const response = await fetch('/api/variation-feedback', {
      method: 'POST',
      body: formData,
    });
    
    if (response.ok) {
      alert('Thanks for your feedback!');
    } else {
      alert('Failed to save feedback. Please try again.');
    }
  } catch (error) {
    console.error('Feedback submission error:', error);
    alert('Error submitting feedback.');
  }
}
`;
