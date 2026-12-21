// Reads one attachment from stdin and writes a bounded JSON result to stdout.
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <PDFKit/PDFKit.h>
#import <ImageIO/ImageIO.h>

static NSString *recognize(CGImageRef image) {
    if (!image) return @"";
    VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
    request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
    request.recognitionLanguages = @[@"pt-BR", @"en-US"];
    request.usesLanguageCorrection = NO; // Preserve names, units and printed numbers.
    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
    if (![handler performRequests:@[request] error:nil]) return @"";
    NSMutableArray *lines = [NSMutableArray array];
    for (VNRecognizedTextObservation *observation in request.results) {
        NSString *line = [observation topCandidates:1].firstObject.string;
        if (line.length) [lines addObject:line];
    }
    return [lines componentsJoinedByString:@"\n"];
}

static CGImageRef pageImage(CGPDFPageRef page) {
    if (!page) return NULL;
    CGRect box = CGPDFPageGetBoxRect(page, kCGPDFCropBox);
    if (!isfinite(box.size.width) || !isfinite(box.size.height) ||
        box.size.width < 1 || box.size.height < 1) return NULL;
    CGFloat scale = MIN(2.5, 2400.0 / MAX(box.size.width,box.size.height));
    size_t width = MAX(1,ceil(box.size.width*scale)), height = MAX(1,ceil(box.size.height*scale));
    if (abs(CGPDFPageGetRotationAngle(page)) % 180 == 90) {
        size_t swap = width; width = height; height = swap;
    }
    CGColorSpaceRef gray = CGColorSpaceCreateDeviceGray();
    CGContextRef ctx = CGBitmapContextCreate(NULL,width,height,8,0,gray,(CGBitmapInfo)kCGImageAlphaNone);
    CGColorSpaceRelease(gray);
    if (!ctx) return NULL;
    CGRect rect = CGRectMake(0,0,width,height);
    CGContextSetGrayFillColor(ctx,1,1);
    CGContextFillRect(ctx,rect);
    CGContextConcatCTM(ctx,CGPDFPageGetDrawingTransform(page,kCGPDFCropBox,rect,0,true));
    CGContextDrawPDFPage(ctx,page);
    CGImageRef image = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return image;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        NSData *data = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        NSMutableArray *pages = [NSMutableArray array];
        BOOL complete = YES, usedOCR = NO;
        NSUInteger chars = 0;
        if (argc == 2 && !strcmp(argv[1],"pdf")) {
            PDFDocument *pdf = [[PDFDocument alloc] initWithData:data];
            complete = pdf && !pdf.isLocked && pdf.pageCount > 0 && pdf.pageCount <= 12;
            for (NSUInteger i = 0; !pdf.isLocked && i < MIN(pdf.pageCount,12); i++) {
                @autoreleasepool {
                    PDFPage *page = [pdf pageAtIndex:i];
                    NSString *text = [page.string stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
                    if (!text.length) {
                        usedOCR = YES;
                        CGImageRef image = pageImage(page.pageRef);
                        text = recognize(image);
                        if (image) CGImageRelease(image);
                    }
                    if (!text.length) complete = NO;
                    if (text.length > 50000-chars) {
                        text = [text substringToIndex:50000-chars]; complete = NO;
                    }
                    if (text.length) [pages addObject:text];
                    chars += text.length;
                    if (chars >= 50000 && i+1 < pdf.pageCount) { complete = NO; break; }
                }
            }
        } else {
            usedOCR = YES;
            CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data,NULL);
            NSDictionary *opts = @{(__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
                                   (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform:@YES,
                                   (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize:@2600};
            NSDictionary *properties = source ? CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source,0,NULL)) : nil;
            double width = [properties[(__bridge NSString *)kCGImagePropertyPixelWidth] doubleValue];
            double height = [properties[(__bridge NSString *)kCGImagePropertyPixelHeight] doubleValue];
            BOOL withinLimit = width > 0 && height > 0 && width*height <= 50000000;
            CGImageRef image = withinLimit ? CGImageSourceCreateThumbnailAtIndex(source,0,(__bridge CFDictionaryRef)opts) : NULL;
            NSString *text = recognize(image);
            if (image) CGImageRelease(image);
            if (source) CFRelease(source);
            if (text.length) [pages addObject:text]; else complete = NO;
        }
        NSDictionary *result = @{@"text":[pages componentsJoinedByString:@"\n\n"], @"method":usedOCR?@"ocr":@"pdf", @"complete":@(complete)};
        NSData *json = [NSJSONSerialization dataWithJSONObject:result options:0 error:nil];
        if (!json) return 1;
        [[NSFileHandle fileHandleWithStandardOutput] writeData:json];
    }
    return 0;
}
